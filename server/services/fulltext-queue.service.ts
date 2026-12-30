/**
 * 全文异步抓取队列（单进程内存队列，不引入 Redis）
 *
 * - RSS 入库后入队，不阻塞订阅源刷新
 * - 全局并发 + 按域名并发/最小间隔限流
 * - 同链接去重（排队/重试期间只保留一个任务）
 * - 429 按 Retry-After 退避；5xx/超时/网络错误指数退避；超过最大尝试次数后放弃并保留 RSS 原文
 * - 单实例进程内队列，进程重启会丢失未完成任务（后续如需持久化/多实例再引入外置队列）
 */

import type { DataSource } from 'typeorm'
import { Article } from '@/server/entities/article.entity'
import { logger } from '@/server/utils/logger'
import { sanitizeLogText } from '@/server/utils/log-sanitize'
import { FULLTEXT_MAX_BYTES, getFullText } from '@/lib/rss/fulltext'
import { assessContentQuality } from '@/lib/rss/extract-quality'
import { htmlToSnippet } from '@/lib/rss/sanitize'
import { FetchHttpError } from '@/lib/rss/fetcher'

export interface FullTextQueueConfig {
    /** 全局最大并发（默认 5） */
    concurrency: number
    /** 单域名最大并发（默认 1） */
    domainConcurrency: number
    /** 同一域名两次请求的最小间隔（毫秒，默认 1000） */
    domainIntervalMs: number
    /** 单个任务最大尝试次数（默认 3） */
    maxAttempts: number
    /** 指数退避基础延迟（毫秒，默认 2000） */
    retryBaseMs: number
    /** 最大退避延迟（毫秒，默认 10 分钟；Retry-After 超过该值时封顶） */
    maxRetryDelayMs: number
    /** 队列中同时存在的不同链接任务上限（默认 1000） */
    maxPending: number
}

export type FullTextEnqueueResult = 'queued' | 'merged' | 'rejected'
export type FullTextWaitResult = 'completed' | 'timed-out'

export interface FullTextTarget {
    dataSource: DataSource
    articleId: string
    title?: string | null
}

export interface FullTextJob extends FullTextTarget {
    link: string
    proxyUrl?: string | null
}

interface PendingJob {
    link: string
    proxyUrl?: string | null
    targets: FullTextTarget[]
    attempts: number
    notBefore: number
    domain: string
    dedupeKey: string
}

export interface FullTextQueueOptions {
    config?: FullTextQueueConfig
    processor?: (job: FullTextJob, targets: FullTextTarget[]) => Promise<void>
    now?: () => number
}

const DEFAULT_FULLTEXT_CONCURRENCY = 5
const DEFAULT_FULLTEXT_DOMAIN_CONCURRENCY = 1
const DEFAULT_FULLTEXT_DOMAIN_INTERVAL_MS = 1000
const DEFAULT_FULLTEXT_MAX_ATTEMPTS = 3
const DEFAULT_FULLTEXT_RETRY_BASE_MS = 2000
const DEFAULT_FULLTEXT_MAX_RETRY_DELAY_MS = 10 * 60 * 1000
const DEFAULT_FULLTEXT_MAX_PENDING = 1000
const MAX_TIMER_DELAY_MS = 2_147_483_647

function parsePositiveInt(value: string | undefined, fallback: number): number {
    if (!value) {
        return fallback
    }
    const parsed = Number(value)
    return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback
}

function parseNonNegativeInt(value: string | undefined, fallback: number): number {
    if (!value) {
        return fallback
    }
    const parsed = Number(value)
    return Number.isInteger(parsed) && parsed >= 0 ? parsed : fallback
}

/** 读取全文队列配置（动态读取环境变量；默认单实例安全值） */
export function resolveFullTextQueueConfig(env: NodeJS.ProcessEnv = process.env): FullTextQueueConfig {
    return {
        concurrency: parsePositiveInt(env.FULLTEXT_CONCURRENCY, DEFAULT_FULLTEXT_CONCURRENCY),
        domainConcurrency: parsePositiveInt(env.FULLTEXT_DOMAIN_CONCURRENCY, DEFAULT_FULLTEXT_DOMAIN_CONCURRENCY),
        domainIntervalMs: parseNonNegativeInt(env.FULLTEXT_DOMAIN_INTERVAL_MS, DEFAULT_FULLTEXT_DOMAIN_INTERVAL_MS),
        maxAttempts: parsePositiveInt(env.FULLTEXT_MAX_ATTEMPTS, DEFAULT_FULLTEXT_MAX_ATTEMPTS),
        retryBaseMs: Math.min(MAX_TIMER_DELAY_MS, parsePositiveInt(env.FULLTEXT_RETRY_BASE_MS, DEFAULT_FULLTEXT_RETRY_BASE_MS)),
        maxRetryDelayMs: Math.min(MAX_TIMER_DELAY_MS, parsePositiveInt(env.FULLTEXT_MAX_RETRY_DELAY_MS, DEFAULT_FULLTEXT_MAX_RETRY_DELAY_MS)),
        maxPending: parsePositiveInt(env.FULLTEXT_MAX_PENDING, DEFAULT_FULLTEXT_MAX_PENDING),
    }
}

function parseFetchableUrl(link: string | null | undefined): URL | null {
    if (!link) {
        return null
    }
    try {
        const parsed = new URL(link)
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
            return null
        }
        return parsed
    } catch {
        return null
    }
}

function describeError(error: unknown): string {
    if (error instanceof Error) {
        return `${error.name}: ${sanitizeLogText(error.message, 300)}`
    }
    return sanitizeLogText(error, 300)
}

type FullTextPatch = Partial<Pick<Article,
    | 'content'
    | 'contentSnippet'
    | 'author'
    | 'summary'
    | 'pubDate'
    | 'fullTextStatus'
    | 'fullTextSource'
    | 'fullTextScore'>>

async function updateTarget(target: FullTextTarget, patch: FullTextPatch): Promise<void> {
    await target.dataSource.getRepository(Article).update({ id: target.articleId }, patch)
}

async function markTargetsStatus(targets: FullTextTarget[], status: string, score: number | null): Promise<void> {
    for (const target of targets) {
        await updateTarget(target, { fullTextStatus: status, fullTextSource: 'rss', fullTextScore: score })
    }
}

async function defaultProcessor(job: FullTextJob, targets: FullTextTarget[]): Promise<void> {
    const fullText = await getFullText(job.link, { proxyUrl: job.proxyUrl ?? null, maxBytes: FULLTEXT_MAX_BYTES })
    const content = fullText.content ?? ''
    if (!content) {
        await markTargetsStatus(targets, 'fallback', null)
        return
    }
    const quality = assessContentQuality(content)
    for (const target of targets) {
        const articleRepository = target.dataSource.getRepository(Article)
        const article = await articleRepository.findOneBy({ id: target.articleId })
        if (!article) {
            continue
        }
        if (content.length < (article.content?.length ?? 0)) {
            await updateTarget(target, { fullTextStatus: 'fallback', fullTextSource: 'rss', fullTextScore: quality.score })
            continue
        }
        if (!quality.accepted) {
            logger.warn(`全文质量不足，保留原文（${sanitizeLogText(article.title ?? job.link, 256)}）: 分数 ${quality.score}，${quality.reasons.join('、') || '未达阈值'}`)
            await updateTarget(target, { fullTextStatus: 'fallback', fullTextSource: 'rss', fullTextScore: quality.score })
            continue
        }
        const patch: FullTextPatch = {
            content,
            fullTextStatus: 'fetched',
            fullTextSource: 'static',
            fullTextScore: quality.score,
        }
        const snippet = htmlToSnippet(content)
        if (snippet !== '') {
            patch.contentSnippet = snippet
        }
        patch.author = article.author ?? fullText.author ?? null
        patch.summary = article.summary ?? fullText.excerpt ?? null
        if (!article.pubDate && fullText.datePublished) {
            const date = new Date(fullText.datePublished)
            if (!Number.isNaN(date.getTime())) {
                patch.pubDate = date
            }
        }
        await updateTarget(target, patch)
    }
}

export class FullTextQueue {
    readonly config: FullTextQueueConfig
    private readonly processor: (job: FullTextJob, targets: FullTextTarget[]) => Promise<void>
    private readonly now: () => number
    private readonly pending: PendingJob[] = []
    private readonly activeJobs = new Map<string, PendingJob>()
    private readonly activeByDomain = new Map<string, number>()
    private readonly lastStartByDomain = new Map<string, number>()
    private readonly idleWaiters: (() => void)[] = []

    private readonly articleWaiters = new Set<{
        ids: Set<string>
        resolve: (result: FullTextWaitResult) => void
        timer: ReturnType<typeof setTimeout>
    }>()

    private activeTotal = 0
    private timer: ReturnType<typeof setTimeout> | null = null

    constructor(options: FullTextQueueOptions = {}) {
        this.config = options.config ?? resolveFullTextQueueConfig()
        this.processor = options.processor ?? defaultProcessor
        this.now = options.now ?? (() => Date.now())
    }

    /**
     * 入队全文抓取任务
     *
     * @returns queued=新入队；merged=同链接合并到既有任务的订阅者；rejected=无效链接或队列容量已满
     */
    enqueue(job: FullTextJob): FullTextEnqueueResult {
        const parsed = parseFetchableUrl(job.link)
        if (!parsed) {
            return 'rejected'
        }
        parsed.hash = ''
        const dedupeKey = parsed.toString()
        const target: FullTextTarget = {
            dataSource: job.dataSource,
            articleId: job.articleId,
            title: job.title,
        }
        const existing = this.activeJobs.get(dedupeKey)
        if (existing) {
            if (!existing.targets.some((item) => item.articleId === target.articleId)) {
                existing.targets.push(target)
            }
            return 'merged'
        }
        if (this.activeJobs.size >= this.config.maxPending) {
            logger.warn(`全文队列已达上限（${this.config.maxPending}），跳过入队: ${sanitizeLogText(job.title ?? job.link, 256)}`)
            return 'rejected'
        }
        const pendingJob: PendingJob = {
            link: job.link,
            proxyUrl: job.proxyUrl,
            targets: [target],
            attempts: 0,
            notBefore: 0,
            domain: parsed.hostname.toLowerCase(),
            dedupeKey,
        }
        this.activeJobs.set(dedupeKey, pendingJob)
        this.pending.push(pendingJob)
        this.schedule()
        return 'queued'
    }

    /** 等待队列空闲（测试与优雅收尾使用） */
    waitForIdle(): Promise<void> {
        if (this.pending.length === 0 && this.activeTotal === 0) {
            return Promise.resolve()
        }
        return new Promise((resolve) => {
            this.idleWaiters.push(resolve)
        })
    }

    private isArticlePending(articleId: string): boolean {
        for (const job of this.activeJobs.values()) {
            if (job.targets.some((target) => target.articleId === articleId)) {
                return true
            }
        }
        return false
    }

    /**
     * 等待指定文章的全文任务到达终态（成功、fallback 或最终 failed），或超时。
     * 未在队列中的文章视为已完成。
     */
    waitForArticles(articleIds: string[], timeoutMs: number): Promise<FullTextWaitResult> {
        const pendingIds = new Set(articleIds.filter((id) => this.isArticlePending(id)))
        if (pendingIds.size === 0) {
            return Promise.resolve('completed')
        }
        if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
            return Promise.resolve('timed-out')
        }
        return new Promise((resolve) => {
            const waiter = {
                ids: pendingIds,
                resolve,
                timer: setTimeout(() => {
                    this.articleWaiters.delete(waiter)
                    resolve('timed-out')
                }, timeoutMs),
            }
            this.articleWaiters.add(waiter)
        })
    }

    private notifyArticleWaiters(): void {
        for (const waiter of Array.from(this.articleWaiters)) {
            const stillPending = Array.from(waiter.ids).some((id) => this.isArticlePending(id))
            if (stillPending) {
                continue
            }
            clearTimeout(waiter.timer)
            this.articleWaiters.delete(waiter)
            waiter.resolve('completed')
        }
    }

    private resolveRetryDelay(error: unknown, attemptsUsed: number): number | null {
        const backoff = Math.min(
            this.config.maxRetryDelayMs,
            this.config.retryBaseMs * 2 ** Math.max(0, attemptsUsed - 1),
        )
        if (error instanceof FetchHttpError) {
            if (error.status === 429) {
                const retryAfter = typeof error.retryAfterMs === 'number' ? error.retryAfterMs : backoff
                return Math.min(this.config.maxRetryDelayMs, Math.max(0, retryAfter))
            }
            if (error.status >= 500) {
                return backoff
            }
            return null
        }
        return backoff
    }

    private schedule(): void {
        if (this.timer) {
            clearTimeout(this.timer)
            this.timer = null
        }
        const now = this.now()
        let nextWake = Number.POSITIVE_INFINITY
        for (let index = 0; index < this.pending.length && this.activeTotal < this.config.concurrency;) {
            const job = this.pending[index]!
            const activeForDomain = this.activeByDomain.get(job.domain) ?? 0
            if (activeForDomain >= this.config.domainConcurrency) {
                index += 1
                continue
            }
            const lastStart = this.lastStartByDomain.get(job.domain) ?? Number.NEGATIVE_INFINITY
            const earliestStart = Math.max(job.notBefore, lastStart + this.config.domainIntervalMs)
            if (earliestStart > now) {
                nextWake = Math.min(nextWake, earliestStart)
                index += 1
                continue
            }
            this.pending.splice(index, 1)
            this.startJob(job, now)
        }
        if (this.pending.length > 0 && this.activeTotal < this.config.concurrency && nextWake !== Number.POSITIVE_INFINITY) {
            this.timer = setTimeout(() => {
                this.timer = null
                this.schedule()
            }, Math.max(0, nextWake - now))
        }
        if (this.pending.length === 0 && this.activeTotal === 0) {
            const waiters = this.idleWaiters.splice(0)
            for (const resolve of waiters) {
                resolve()
            }
        }
    }

    private startJob(job: PendingJob, startedAt: number): void {
        this.activeTotal += 1
        this.activeByDomain.set(job.domain, (this.activeByDomain.get(job.domain) ?? 0) + 1)
        this.lastStartByDomain.set(job.domain, startedAt)
        const primary = job.targets[0]!
        const jobView: FullTextJob = {
            ...primary,
            link: job.link,
            proxyUrl: job.proxyUrl,
        }
        void Promise.resolve()
            .then(() => this.processor(jobView, job.targets))
            .then(
                () => this.finishJob(job, true),
                (error: unknown) => this.finishJob(job, false, error),
            )
            .catch((finishError: unknown) => {
                logger.debug(`全文队列收尾异常: ${describeError(finishError)}`)
            })
    }

    private async finishJob(job: PendingJob, succeeded: boolean, error?: unknown): Promise<void> {
        this.activeTotal -= 1
        const nextActive = (this.activeByDomain.get(job.domain) ?? 1) - 1
        if (nextActive <= 0) {
            this.activeByDomain.delete(job.domain)
        } else {
            this.activeByDomain.set(job.domain, nextActive)
        }
        const label = sanitizeLogText(job.targets[0]?.title ?? job.link, 256)
        try {
            if (succeeded) {
                this.activeJobs.delete(job.dedupeKey)
            } else {
                const attemptsUsed = job.attempts + 1
                const retryDelay = attemptsUsed < this.config.maxAttempts
                    ? this.resolveRetryDelay(error, attemptsUsed)
                    : null
                if (retryDelay !== null) {
                    job.attempts = attemptsUsed
                    job.notBefore = this.now() + retryDelay
                    this.pending.push(job)
                    logger.warn(`全文抓取已失败 ${attemptsUsed}/${this.config.maxAttempts} 次，${retryDelay}ms 后重试（${label}）: ${describeError(error)}`)
                } else {
                    this.activeJobs.delete(job.dedupeKey)
                    logger.warn(`全文抓取失败，保留原文（${label}）: ${describeError(error)}`)
                    await markTargetsStatus(job.targets, 'failed', null)
                }
            }
        } catch (finishError) {
            logger.warn(`全文队列收尾写回失败（${label}）: ${describeError(finishError)}`)
        } finally {
            this.notifyArticleWaiters()
            this.schedule()
        }
    }
}

/** 模块级共享队列（单进程内所有 FeedFetchService 实例共享限流/去重） */
export const fullTextQueue = new FullTextQueue()
