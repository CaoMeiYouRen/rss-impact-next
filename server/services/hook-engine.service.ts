/**
 * Hook 执行引擎（2B 基础设施 + notification / webhook 基础执行）
 *
 * - 正常触发：文章入库后按 feeed 关联 Hook 过滤文章，按类型优先级进入 p-queue
 * - 反转触发：抓取/解析/入库失败时仅派发该 feed 的 isReversed notification/webhook Hook，
 *   最近 1 小时日志数达到 REVERSE_TRIGGER_LIMIT 时跳过，防止错误风暴
 * - 严格归属：仅加载 hook.userId === feed.userId 且关联该 feed 的 Hook，代理配置也校验归属
 * - 单任务异常/超时隔离，不向调用方抛出；HookLog 生命周期由 HookLogService 负责
 * - regular / aiSummary / download / bitTorrent 执行器在 2C/2D 接入，本切片仅记录调试日志
 */
import dayjs from 'dayjs'
import { In, type DataSource } from 'typeorm'
import {
    getHookPriority,
    hookQueues,
    type HookQueues,
} from './hook-queue'
import { HookLogService } from './hook-log.service'
import { runPushAllInOne } from './hook-notification'
import {
    fullTextQueue as defaultFullTextQueue,
    type FullTextWaitResult,
} from './fulltext-queue.service'
import { executeRegularHook } from './executors/regular.executor'
import { executeAiSummaryHook } from './executors/ai-summary.executor'
import { executeDownloadHook } from './executors/download.executor'
import { executeBitTorrentHook } from './executors/bit-torrent.executor'
import { retryBackoff } from '@/lib/rss/retry'
import { getDataSource } from '@/server/database'
import { Feed } from '@/server/entities/feed.entity'
import { Hook } from '@/server/entities/hook.entity'
import { HookLog } from '@/server/entities/hook-log.entity'
import { Article } from '@/server/entities/article.entity'
import { filterArticles } from '@/lib/hooks/filter'
import type {
    AISummaryHookConfig,
    BitTorrentHookConfig,
    DownloadHookConfig,
    NotificationHookConfig,
    RegularHookConfig,
    WebhookHookConfig,
} from '@/lib/hooks/types'
import {
    articlesFormat,
    articleItemFormat,
    splitStringWithLineBreak,
} from '@/lib/hooks/article-format'
import { outboundRequest, isSsrfBlockedError, type OutboundHeaders } from '@/lib/outbound/request'
import { logger } from '@/server/utils/logger'
import { sanitizeLogText } from '@/server/utils/log-sanitize'

export interface FullTextWaiter {
    waitForArticles: (articleIds: string[], timeoutMs: number) => Promise<FullTextWaitResult>
}

export interface HookEngineOptions {
    dataSource?: DataSource
    queues?: HookQueues
    logService?: HookLogService
    pushRunner?: typeof runPushAllInOne
    /** 全文等待队列（测试可注入；默认模块级共享队列） */
    fullTextQueue?: FullTextWaiter
    /** 依赖全文 Hook 的等待超时（毫秒，默认 FULLTEXT_HOOK_WAIT_TIMEOUT_MS 或 15000） */
    fullTextWaitTimeoutMs?: number
    /** 通知 Hook 等待 AI 总结完成的重试参数（默认 10 次 / 10s 起 / 2 分钟上限，避免超出 10 分钟队列任务超时） */
    aiSummaryWaitOptions?: {
        maxRetries?: number
        initialInterval?: number
        maxInterval?: number
    }
    /** BitTorrent 体积未知轮询参数（测试可注入更短间隔） */
    bitTorrentPollOptions?: {
        maxRetries?: number
        initialInterval?: number
        maxInterval?: number
    }
}

const DEFAULT_FULLTEXT_HOOK_WAIT_TIMEOUT_MS = 15 * 1000
const FULLTEXT_DEPENDENT_HOOK_TYPES = new Set(['notification', 'webhook', 'regular', 'aiSummary'])

/** 是否依赖全文内容（决定是否等待全文任务后再执行 Hook；download/bitTorrent 不依赖正文） */
export function hookRequiresFullText(type: string): boolean {
    return FULLTEXT_DEPENDENT_HOOK_TYPES.has(type)
}

/** 读取依赖全文 Hook 的等待超时（毫秒） */
export function resolveFullTextHookWaitTimeoutMs(env: NodeJS.ProcessEnv = process.env): number {
    return Math.min(2_147_483_647, parsePositiveInt(env.FULLTEXT_HOOK_WAIT_TIMEOUT_MS, DEFAULT_FULLTEXT_HOOK_WAIT_TIMEOUT_MS))
}

const DEFAULT_NOTIFICATION_MAX_LENGTH = 4096
const MAX_MERGED_CHUNKS = 5
const MAX_SINGLE_CHUNKS = 3
const SAFE_FEED_FIELDS = ['id', 'title', 'url', 'description', 'imageUrl'] as const

/** 通知 Hook 等待 AI 总结的默认重试参数（累计退避约 140s，低于队列 10 分钟超时） */
export const DEFAULT_AI_SUMMARY_WAIT_OPTIONS = {
    maxRetries: 10,
    initialInterval: 10 * 1000,
    maxInterval: 2 * 60 * 1000,
} as const

function parsePositiveInt(value: string | undefined, fallback: number): number {
    if (!value) {
        return fallback
    }
    const parsed = Number(value)
    return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback
}

/** 反转触发默认限流（最近 1 小时同一 feed 的 HookLog 数） */
export function resolveReverseTriggerLimit(env: NodeJS.ProcessEnv = process.env): number {
    return parsePositiveInt(env.REVERSE_TRIGGER_LIMIT, 10)
}

function isProduction(): boolean {
    return process.env.NODE_ENV === 'production'
}

function toError(error: unknown): Error {
    if (error instanceof Error) {
        return error
    }
    return new Error(typeof error === 'string' ? error : '未知错误')
}

function normalizeCause(cause: unknown): unknown {
    if (cause === undefined) {
        return undefined
    }
    if (cause instanceof Error) {
        return { name: cause.name, message: cause.message, stack: cause.stack }
    }
    if (typeof cause === 'string' || typeof cause === 'number' || typeof cause === 'boolean') {
        return cause
    }
    try {
        return JSON.parse(JSON.stringify(cause)) as unknown
    } catch {
        return '无法序列化的错误原因'
    }
}

function formatCauseForText(cause: unknown): string {
    const normalized = normalizeCause(cause)
    if (normalized === undefined) {
        return ''
    }
    if (typeof normalized === 'string') {
        return normalized
    }
    return JSON.stringify(normalized)
}

function extractResponseHeaders(error: unknown): unknown {
    if (!error || typeof error !== 'object') {
        return undefined
    }
    const response = (error as { response?: { headers?: unknown }, cause?: unknown }).response
    if (response?.headers !== undefined) {
        return response.headers
    }
    const cause = (error as { cause?: unknown }).cause
    if (cause && typeof cause === 'object' && cause !== error) {
        return extractResponseHeaders(cause)
    }
    return undefined
}

function normalizeWebhookHeaders(headers?: Record<string, unknown>): OutboundHeaders | undefined {
    if (!headers) {
        return undefined
    }
    const result: OutboundHeaders = {}
    for (const [key, value] of Object.entries(headers)) {
        if (value === undefined || value === null) {
            continue
        }
        if (Array.isArray(value)) {
            result[key] = value.map((item) => String(item))
        } else if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
            result[key] = value
        } else {
            result[key] = JSON.stringify(value)
        }
    }
    return result
}

/** 文章 → Webhook 安全 payload（显式字段映射，排除 userId/关联等内部字段） */
export function serializeArticleForHook(article: Article): Record<string, unknown> {
    const date = article.pubDate ? new Date(article.pubDate) : null
    const pubDate = date && !Number.isNaN(date.getTime()) ? date.toISOString() : null
    return {
        id: article.id,
        guid: article.guid,
        link: article.link ?? null,
        title: article.title ?? null,
        content: article.content ?? null,
        contentSnippet: article.contentSnippet ?? null,
        summary: article.summary ?? null,
        aiSummary: article.aiSummary ?? null,
        pubDate,
        author: article.author ?? null,
        categories: article.categories ?? null,
        enclosureUrl: article.enclosureUrl ?? null,
        enclosureType: article.enclosureType ?? null,
        enclosureLength: article.enclosureLength ?? null,
        fullTextStatus: article.fullTextStatus ?? 'skipped',
        fullTextSource: article.fullTextSource ?? null,
        fullTextScore: article.fullTextScore ?? null,
    }
}

/** Feed 安全摘要（反转 Webhook/通知使用，不暴露 userId/代理等内部字段） */
export function serializeFeedSummary(feed: Pick<Feed, 'id' | 'title' | 'url' | 'description' | 'imageUrl'>): Record<string, unknown> {
    const result: Record<string, unknown> = {}
    for (const field of SAFE_FEED_FIELDS) {
        result[field] = feed[field] ?? null
    }
    return result
}

export class HookEngineService {
    private readonly dataSource?: DataSource
    private readonly queues: HookQueues
    private readonly logService: HookLogService
    private readonly pushRunner: typeof runPushAllInOne
    private readonly fullTextQueue: FullTextWaiter
    private readonly fullTextWaitTimeoutMs: number
    private readonly aiSummaryWaitOptions: NonNullable<HookEngineOptions['aiSummaryWaitOptions']>
    private readonly bitTorrentPollOptions: NonNullable<HookEngineOptions['bitTorrentPollOptions']>

    constructor(options: HookEngineOptions = {}) {
        this.dataSource = options.dataSource
        this.queues = options.queues ?? hookQueues
        this.logService = options.logService ?? new HookLogService(options.dataSource)
        this.pushRunner = options.pushRunner ?? runPushAllInOne
        this.fullTextQueue = options.fullTextQueue ?? defaultFullTextQueue
        this.fullTextWaitTimeoutMs = options.fullTextWaitTimeoutMs ?? resolveFullTextHookWaitTimeoutMs()
        this.aiSummaryWaitOptions = options.aiSummaryWaitOptions ?? {}
        this.bitTorrentPollOptions = options.bitTorrentPollOptions ?? {}
    }

    private async getSource(): Promise<DataSource> {
        return this.dataSource ?? getDataSource()
    }

    private async loadHooksForFeed(feed: Feed, mode: 'normal' | 'reverse'): Promise<Hook[]> {
        const dataSource = await this.getSource()
        const repository = dataSource.getRepository(Hook)
        const qb = repository.createQueryBuilder('hook')
            .leftJoinAndSelect('hook.proxyConfig', 'proxyConfig')
            .innerJoin('hook.feeds', 'feed', 'feed.id = :feedId', { feedId: feed.id })
            .where('hook.userId = :userId', { userId: feed.userId })
        if (mode === 'normal') {
            qb.andWhere('hook.isReversed = :isReversed', { isReversed: false })
        } else {
            qb.andWhere('hook.isReversed = :isReversed', { isReversed: true })
                .andWhere('hook.type IN (:...types)', { types: ['notification', 'webhook'] })
        }
        const hooks = await qb.getMany()
        return hooks.filter((hook) => hook.userId === feed.userId)
    }

    private getOwnedProxyUrl(hook: Hook): string | null {
        const proxyConfig = hook.proxyConfig
        if (!proxyConfig) {
            return null
        }
        if (proxyConfig.userId !== hook.userId) {
            logger.warn(`Hook（${sanitizeLogText(hook.id, 120)}）代理配置归属异常，已忽略该代理`)
            return null
        }
        return proxyConfig.url
    }

    /**
     * 正常触发 Hook（过滤后文章为空则跳过；不等待 Hook 执行完成）
     *
     * - 不依赖全文的 Hook（download/bitTorrent）保持入库后即时触发
     * - 依赖全文的 Hook（notification/webhook/regular/aiSummary）在存在 pending 全文任务时等待队列完成；
     *   等待超时回退 RSS 原文，将仍为 pending 的文章标注 fullTextStatus=fallback/fullTextSource=rss 后再触发
     */
    async triggerHooks(feed: Feed, articles: Article[]): Promise<void> {
        if (!articles?.length) {
            return
        }
        try {
            const hooks = await this.loadHooksForFeed(feed, 'normal')
            const immediateHooks = hooks.filter((hook) => !hookRequiresFullText(hook.type))
            const dependentHooks = hooks.filter((hook) => hookRequiresFullText(hook.type))
            this.queueNormalHooks(feed, articles, immediateHooks)
            if (!dependentHooks.length) {
                return
            }
            if (!articles.some((article) => article.fullTextStatus === 'pending')) {
                this.queueNormalHooks(feed, articles, dependentHooks)
                return
            }
            void this.dispatchDependentHooksAfterFullText(feed, articles, dependentHooks)
        } catch (error) {
            logger.error(`Hook 正常派发失败（feed ${sanitizeLogText(feed.id, 120)}）: ${sanitizeLogText(error, 400)}`)
        }
    }

    private queueNormalHooks(feed: Feed, articles: Article[], hooks: Hook[]): void {
        for (const hook of hooks) {
            const filtered = filterArticles(articles, {
                filter: hook.filter,
                filterout: hook.filterout,
            })
            if (!filtered.length) {
                continue
            }
            void this.queues.addHook(
                () => this.executeNormalHook(hook, feed, filtered),
                {
                    priority: getHookPriority(hook.type),
                    label: `hook:${hook.type}:${hook.id}`,
                },
            )
        }
    }

    private async dispatchDependentHooksAfterFullText(feed: Feed, articles: Article[], hooks: Hook[]): Promise<void> {
        try {
            const pendingIds = articles
                .filter((article) => article.fullTextStatus === 'pending')
                .map((article) => article.id)
            const waitResult = await this.fullTextQueue.waitForArticles(pendingIds, this.fullTextWaitTimeoutMs)
            let refreshed = await this.reloadArticles(articles)
            const stillPending = refreshed.filter((article) => article.fullTextStatus === 'pending')
            if (waitResult === 'timed-out') {
                logger.warn(`等待全文超时（feed ${sanitizeLogText(feed.id, 120)}，${this.fullTextWaitTimeoutMs}ms），回退 RSS 原文触发 Hook`)
            } else if (stillPending.length > 0) {
                logger.warn(`全文队列已结束但状态仍为 pending（feed ${sanitizeLogText(feed.id, 120)}），按回退 RSS 原文触发 Hook`)
            }
            if (stillPending.length > 0) {
                await this.markFullTextFallback(feed, stillPending)
                refreshed = await this.reloadAfterFallback(refreshed)
            }
            this.queueNormalHooks(feed, refreshed, hooks)
        } catch (error) {
            logger.error(`等待全文后派发 Hook 失败（feed ${sanitizeLogText(feed.id, 120)}）: ${sanitizeLogText(error, 400)}`)
            try {
                this.queueNormalHooks(feed, articles, hooks)
            } catch (queueError) {
                logger.error(`回退派发 Hook 失败（feed ${sanitizeLogText(feed.id, 120)}）: ${sanitizeLogText(queueError, 300)}`)
            }
        }
    }

    private async reloadArticles(articles: Article[]): Promise<Article[]> {
        try {
            const dataSource = await this.getSource()
            const rows = await dataSource.getRepository(Article).find({ where: { id: In(articles.map((article) => article.id)) } })
            const byId = new Map(rows.map((row) => [row.id, row]))
            return articles.map((article) => byId.get(article.id) ?? article)
        } catch (error) {
            logger.warn(`等待全文后重载文章失败，使用现有文章: ${sanitizeLogText(error, 300)}`)
            return articles
        }
    }

    private async markFullTextFallback(feed: Feed, articles: Article[]): Promise<void> {
        const ids = articles.map((article) => article.id)
        try {
            const dataSource = await this.getSource()
            await dataSource.getRepository(Article).update(
                { id: In(ids), fullTextStatus: 'pending' },
                { fullTextStatus: 'fallback', fullTextSource: 'rss', fullTextScore: null },
            )
        } catch (error) {
            logger.warn(`标记全文超时回退失败（feed ${sanitizeLogText(feed.id, 120)}）: ${sanitizeLogText(error, 300)}`)
        }
        for (const article of articles) {
            if (article.fullTextStatus === 'pending') {
                article.fullTextStatus = 'fallback'
                article.fullTextSource = 'rss'
                article.fullTextScore = null
            }
        }
    }

    private async reloadAfterFallback(articles: Article[]): Promise<Article[]> {
        const reloaded = await this.reloadArticles(articles)
        for (const article of reloaded) {
            if (article.fullTextStatus === 'pending') {
                article.fullTextStatus = 'fallback'
                article.fullTextSource = 'rss'
                article.fullTextScore = null
            }
        }
        return reloaded
    }

    /** 别名：正常派发 */
    dispatchNormalHooks(feed: Feed, articles: Article[]): Promise<void> {
        return this.triggerHooks(feed, articles)
    }

    /** 反转触发 Hook（抓取/解析/入库失败；仅 isReversed notification/webhook） */
    async reverseTriggerHooks(feed: Feed, error: unknown): Promise<void> {
        try {
            const normalizedError = toError(error)
            const since = dayjs().subtract(1, 'hour').toDate()
            const recentCount = await this.logService.countRecentByFeed(feed.id, since)
            const limit = resolveReverseTriggerLimit()
            if (recentCount >= limit) {
                logger.warn(`订阅（${sanitizeLogText(feed.id, 120)}）在一小时内 Hook 日志超过 ${limit} 次，跳过反转触发`)
                return
            }
            const hooks = await this.loadHooksForFeed(feed, 'reverse')
            for (const hook of hooks) {
                if (hook.userId !== feed.userId || !hook.isReversed) {
                    continue
                }
                if (hook.type !== 'notification' && hook.type !== 'webhook') {
                    continue
                }
                void this.queues.addHook(
                    () => this.executeReverseHook(hook, feed, normalizedError),
                    {
                        priority: getHookPriority(hook.type),
                        label: `reverse:${hook.type}:${hook.id}`,
                    },
                )
            }
        } catch (dispatchError) {
            logger.error(`Hook 反转派发失败（feed ${sanitizeLogText(feed.id, 120)}）: ${sanitizeLogText(dispatchError, 400)}`)
        }
    }

    /** 别名：反转派发 */
    dispatchReverseHooks(feed: Feed, error: unknown): Promise<void> {
        return this.reverseTriggerHooks(feed, error)
    }

    private async executeNormalHook(hook: Hook, feed: Feed, articles: Article[]): Promise<void> {
        try {
            switch (hook.type) {
                case 'notification':
                    await this.executeNotificationHook(hook, feed, articles)
                    return
                case 'webhook': {
                    const payload = articles.map(serializeArticleForHook)
                    await this.executeWebhook(hook, feed, payload, articles)
                    return
                }
                case 'regular':
                    await this.executeRegularHook(hook, articles)
                    return
                case 'aiSummary':
                    await this.executeAiSummaryHook(hook, articles)
                    return
                case 'download':
                    await this.executeDownloadHook(hook, articles)
                    return
                case 'bitTorrent':
                    await this.executeBitTorrentHook(hook, articles)
                    return
                default:
                    logger.warn(`未匹配到任何类型的 Hook：${sanitizeLogText(String(hook.type), 64)}`)
            }
        } catch (error) {
            logger.error(`Hook 执行异常（${sanitizeLogText(hook.type, 32)}:${sanitizeLogText(hook.id, 120)}）: ${sanitizeLogText(error, 400)}`)
        }
    }

    private async executeRegularHook(hook: Hook, articles: Article[]): Promise<void> {
        try {
            const dataSource = await this.getSource()
            const result = await executeRegularHook({
                config: hook.config as unknown as RegularHookConfig,
                articles,
                articleRepository: dataSource.getRepository(Article),
            })
            logger.debug(`regular Hook 执行完成（${sanitizeLogText(hook.id, 120)}）：更新 ${result.updated} 篇，跳过 ${result.skipped} 篇`)
        } catch (error) {
            logger.error(`regular Hook 执行失败（${sanitizeLogText(hook.id, 120)}）: ${sanitizeLogText(error, 300)}`)
        }
    }

    private async executeAiSummaryHook(hook: Hook, articles: Article[]): Promise<void> {
        try {
            const dataSource = await this.getSource()
            const proxyUrl = this.getOwnedProxyUrl(hook)
            const result = await executeAiSummaryHook({
                config: hook.config as unknown as AISummaryHookConfig,
                articles,
                proxyUrl,
                articleRepository: dataSource.getRepository(Article),
                schedule: (task, article) => this.queues.addAi(task, {
                    label: `ai:${hook.id}:${article.id}`,
                }),
            })
            logger.debug(`aiSummary Hook 执行完成（${sanitizeLogText(hook.id, 120)}）：处理 ${result.processed} 篇，更新 ${result.updated} 篇`)
        } catch (error) {
            logger.error(`aiSummary Hook 执行失败（${sanitizeLogText(hook.id, 120)}）: ${sanitizeLogText(error, 300)}`)
        }
    }

    private async executeDownloadHook(hook: Hook, articles: Article[]): Promise<void> {
        try {
            const dataSource = await this.getSource()
            const proxyUrl = this.getOwnedProxyUrl(hook)
            const result = await executeDownloadHook({
                config: hook.config as unknown as DownloadHookConfig,
                articles,
                userId: hook.userId,
                proxyUrl,
                dataSource,
                schedule: (task, url) => this.queues.addDownload(task, {
                    label: `download:${hook.id}:${url.slice(0, 64)}`,
                }),
            })
            logger.debug(`download Hook 执行完成（${sanitizeLogText(hook.id, 120)}）：成功 ${result.success}，复用 ${result.reused}，跳过 ${result.skipped}，失败 ${result.failed}`)
        } catch (error) {
            logger.error(`download Hook 执行失败（${sanitizeLogText(hook.id, 120)}）: ${sanitizeLogText(error, 300)}`)
        }
    }

    private async executeBitTorrentHook(hook: Hook, articles: Article[]): Promise<void> {
        try {
            const dataSource = await this.getSource()
            const proxyUrl = this.getOwnedProxyUrl(hook)
            const result = await executeBitTorrentHook({
                config: hook.config as unknown as BitTorrentHookConfig,
                articles,
                userId: hook.userId,
                proxyUrl,
                dataSource,
                schedule: (task, article) => this.queues.addBitTorrent(task, {
                    label: `bitTorrent:${hook.id}:${article.id}`,
                }),
                pollOptions: this.bitTorrentPollOptions,
            })
            logger.debug(`bitTorrent Hook 执行完成（${sanitizeLogText(hook.id, 120)}）：成功 ${result.success}，跳过 ${result.skipped}，失败 ${result.failed}`)
        } catch (error) {
            logger.error(`bitTorrent Hook 执行失败（${sanitizeLogText(hook.id, 120)}）: ${sanitizeLogText(error, 300)}`)
        }
    }

    private async waitForAiSummaries(ids: string[]): Promise<Article[]> {
        if (!ids.length) {
            return []
        }
        const dataSource = await this.getSource()
        const repository = dataSource.getRepository(Article)
        const maxRetries = this.aiSummaryWaitOptions.maxRetries ?? DEFAULT_AI_SUMMARY_WAIT_OPTIONS.maxRetries
        const initialInterval = this.aiSummaryWaitOptions.initialInterval ?? DEFAULT_AI_SUMMARY_WAIT_OPTIONS.initialInterval
        const maxInterval = this.aiSummaryWaitOptions.maxInterval ?? DEFAULT_AI_SUMMARY_WAIT_OPTIONS.maxInterval
        try {
            return await retryBackoff(async () => {
                const list = await repository.find({ where: { id: In(ids) } })
                if (list.length < ids.length || list.some((article) => !article.aiSummary)) {
                    throw new Error('AI 总结未全部完成')
                }
                return list
            }, { maxRetries, initialInterval, maxInterval })
        } catch (error) {
            logger.error(`等待 AI 总结超时，继续使用现有内容（${ids.length} 篇）: ${sanitizeLogText(error, 300)}`)
            try {
                return await repository.find({ where: { id: In(ids) } })
            } catch {
                return []
            }
        }
    }

    private async executeReverseHook(hook: Hook, feed: Feed, error: Error): Promise<void> {
        try {
            const includeStack = !isProduction()
            const message = sanitizeLogText(error.message, 1024)
            if (hook.type === 'notification') {
                const config = hook.config as unknown as NotificationHookConfig
                const lines = [
                    `URL：${feed.url}`,
                    `错误名称：${error.name}`,
                    `错误信息：${message}`,
                ]
                if (includeStack) {
                    lines.push(`错误堆栈：${error.stack ?? ''}`, `错误原因：${formatCauseForText(error.cause)}`)
                }
                lines.push(`发生时间：${dayjs().format('YYYY-MM-DD HH:mm:ss.SSS')}`)
                let desp = lines.join('\n')
                if (config.isMarkdown) {
                    desp = desp.replace(/\n/g, '\n\n')
                }
                const title = `检测到【 ${feed.title} 】发生错误，请及时检查`
                await this.queues.addNotification(
                    () => this.sendNotification(hook, feed, [], title, desp),
                    { label: `reverse:notification:${hook.id}` },
                )
                return
            }
            if (hook.type === 'webhook') {
                const payload: Record<string, unknown> = {
                    feed: serializeFeedSummary(feed),
                    message,
                    date: new Date(),
                }
                if (includeStack) {
                    if (error.stack) {
                        payload.stack = error.stack
                    }
                    const cause = normalizeCause(error.cause)
                    if (cause !== undefined) {
                        payload.cause = cause
                    }
                }
                await this.executeWebhook(hook, feed, payload, null)
                return
            }
            logger.warn(`Hook 类型 ${hook.type} 无法反转触发`)
        } catch (hookError) {
            logger.error(`Hook 反转执行异常（${sanitizeLogText(hook.type, 32)}:${sanitizeLogText(hook.id, 120)}）: ${sanitizeLogText(hookError, 400)}`)
        }
    }

    private async createUnknownLog(
        hook: Hook,
        feed: Feed,
        type: 'notification' | 'webhook',
        articles: Pick<Article, 'id'>[] | null,
    ): Promise<HookLog | null> {
        try {
            return await this.logService.startLog({
                userId: hook.userId,
                hookId: hook.id,
                feedId: feed.id,
                type,
                articles,
            })
        } catch (error) {
            logger.error(`HookLog 初始写入失败（${type}:${sanitizeLogText(hook.id, 120)}）: ${sanitizeLogText(error, 300)}`)
            return null
        }
    }

    private async executeNotificationHook(hook: Hook, feed: Feed, articles: Article[]): Promise<void> {
        const config = hook.config as unknown as NotificationHookConfig
        const {
            isMergePush = false,
            isMarkdown = false,
            isSnippet = false,
            onlySummary = false,
            useAiSummary = false,
            appendAiSummary = false,
            maxLength = DEFAULT_NOTIFICATION_MAX_LENGTH,
        } = config
        const effectiveMaxLength = maxLength > 0 ? maxLength : DEFAULT_NOTIFICATION_MAX_LENGTH
        if (articles.length && (useAiSummary || appendAiSummary)) {
            const refreshed = await this.waitForAiSummaries(articles.map((article) => article.id))
            const refreshedById = new Map(refreshed.map((article) => [article.id, article]))
            for (const article of articles) {
                const fresh = refreshedById.get(article.id)
                if (fresh) {
                    article.aiSummary = fresh.aiSummary
                    article.categories = fresh.categories
                    article.summary = fresh.summary
                }
            }
        }
        const formatOption = { isMarkdown, isSnippet, onlySummary, useAiSummary, appendAiSummary }
        const defaultTitle = `检测到【 ${feed.title} 】有更新`
        const notifications: { title: string, desp: string, articles: Article[] }[] = []
        if (isMergePush) {
            const desp = articlesFormat(articles, formatOption)
            const chunks = splitStringWithLineBreak(desp, effectiveMaxLength)
                .filter((chunk) => chunk.trim().length > 0)
                .slice(0, MAX_MERGED_CHUNKS)
            for (const chunk of chunks) {
                notifications.push({ title: defaultTitle, desp: chunk, articles })
            }
        } else {
            for (const article of articles) {
                const formatted = articleItemFormat(article, formatOption)
                const chunks = splitStringWithLineBreak(formatted.text, effectiveMaxLength)
                    .filter((chunk) => chunk.trim().length > 0)
                    .slice(0, MAX_SINGLE_CHUNKS)
                for (const chunk of chunks) {
                    notifications.push({
                        title: formatted.title || defaultTitle,
                        desp: chunk,
                        articles: [article],
                    })
                }
            }
        }
        await Promise.all(notifications.map((notification) => this.queues.addNotification(
            () => this.sendNotification(
                hook,
                feed,
                notification.articles,
                notification.title,
                notification.desp,
            ),
            { label: `notification:${hook.id}` },
        )))
    }

    private async sendNotification(
        hook: Hook,
        feed: Feed,
        articles: Article[],
        title: string,
        desp: string,
    ): Promise<void> {
        const config = hook.config as unknown as NotificationHookConfig
        const maxLength = config.maxLength && config.maxLength > 0 ? config.maxLength : DEFAULT_NOTIFICATION_MAX_LENGTH
        const safeTitle = title.slice(0, 256)
        const safeDesp = desp.slice(0, maxLength)
        const proxyUrl = this.getOwnedProxyUrl(hook)
        const log = await this.createUnknownLog(hook, feed, 'notification', articles)
        try {
            const response = await this.pushRunner(safeTitle, safeDesp, config, proxyUrl)
            const responseRecord = response && typeof response === 'object'
                ? response as Record<string, unknown>
                : {}
            if (log) {
                await this.logService.completeLog(log, {
                    status: 'success',
                    statusCode: typeof responseRecord.status === 'number' ? responseRecord.status : undefined,
                    statusText: typeof responseRecord.statusText === 'string' ? responseRecord.statusText : undefined,
                    data: responseRecord.data !== undefined ? responseRecord.data : response,
                    headers: responseRecord.headers ?? undefined,
                })
            }
            logger.debug(`通知推送成功（${sanitizeLogText(config.type, 64)}）`)
        } catch (error) {
            if (isSsrfBlockedError(error)) {
                logger.warn(`通知推送被安全策略拒绝（hook ${sanitizeLogText(hook.id, 120)}）: ${sanitizeLogText(error, 300)}`)
            } else {
                logger.error(`通知推送失败（hook ${sanitizeLogText(hook.id, 120)}）: ${sanitizeLogText(error, 300)}`)
            }
            if (log) {
                await this.logService.failLog(log, error, {
                    headers: extractResponseHeaders(error),
                })
            }
        }
    }

    private async executeWebhook(
        hook: Hook,
        feed: Feed,
        payload: unknown,
        articles: Article[] | null,
    ): Promise<void> {
        const config = hook.config as unknown as WebhookHookConfig
        const proxyUrl = this.getOwnedProxyUrl(hook)
        const log = await this.createUnknownLog(hook, feed, 'webhook', articles)
        try {
            if (!config?.url) {
                throw new Error('Webhook 未配置请求地址')
            }
            const timeoutMs = (config.timeout && config.timeout > 0 ? config.timeout : 60) * 1000
            const response = await outboundRequest({
                url: config.url,
                method: (config.method ?? 'GET').toUpperCase(),
                headers: normalizeWebhookHeaders(config.headers),
                query: config.query,
                data: payload,
                timeoutMs,
                proxyUrl,
                responseType: 'auto',
            })
            if (log) {
                await this.logService.completeLog(log, {
                    status: 'success',
                    statusCode: response.status,
                    statusText: response.statusText,
                    data: response.data,
                    headers: response.headers,
                })
            }
            logger.debug(`Webhook 执行成功（${sanitizeLogText(hook.id, 120)}）`)
        } catch (error) {
            if (isSsrfBlockedError(error)) {
                logger.warn(`Webhook 目标地址被安全策略拒绝（hook ${sanitizeLogText(hook.id, 120)}）`)
            } else {
                logger.error(`Webhook 执行失败（hook ${sanitizeLogText(hook.id, 120)}）: ${sanitizeLogText(error, 300)}`)
            }
            if (log) {
                await this.logService.failLog(log, error, {
                    headers: extractResponseHeaders(error),
                })
            }
        }
    }
}

