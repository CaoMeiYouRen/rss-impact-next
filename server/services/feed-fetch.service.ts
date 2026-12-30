/**
 * RSS 采集服务（对齐旧版 TasksService.getRssContent 主链路）
 *
 * 流程：拉取 → 解析 → 元信息兜底 → GUID 去重 → 批量入库 → 全文异步入队（可选）→ 更新采集状态
 */

import { In, type DataSource, type Repository } from 'typeorm'
import { HookEngineService } from './hook-engine.service'
import { fullTextQueue as defaultFullTextQueue, type FullTextQueue } from './fulltext-queue.service'
import { getDataSource } from '@/server/database'
import { Feed } from '@/server/entities/feed.entity'
import { Article } from '@/server/entities/article.entity'
import { logger } from '@/server/utils/logger'
import { fetchUrl } from '@/lib/rss/fetcher'
import { MAX_FEED_ITEMS, isHttpUrl, parseFeed } from '@/lib/rss/parser'
import { retryBackoff } from '@/lib/rss/retry'
import { rssItemToArticleInput } from '@/lib/rss/article-mapper'
import { sanitizeLogText } from '@/server/utils/log-sanitize'
import type { ArticleInput, ParsedFeed } from '@/lib/rss/types'

export interface FeedFetchResult {
    feedId: string
    feedTitle: string
    ok: boolean
    newArticleCount: number
    skippedCount: number
    error?: string
}

/** RSS 拉取默认超时（对齐旧版 60s） */
const FETCH_TIMEOUT_MS = 60 * 1000

/** RSS XML 响应体上限（5 MiB） */
const MAX_FEED_XML_BYTES = 5 * 1024 * 1024

/** 单次抓取最多自动抓取全文的文章数 */
const MAX_FULLTEXT_ARTICLES = 50

/** 单次抓取实际生效的最大重试次数（防止长时间占用） */
const MAX_EFFECTIVE_RETRIES = 3

/** 数据库分批大小（SQLite 参数上限 999，取安全余量） */
const DB_BATCH_SIZE = 500

/**
 * 模块级共享 in-flight 注册表（审计 RG-W02 处置：跨实例防重复入库）
 *
 * 调度器与 API 路由各自 new FeedFetchService()（每请求/每 tick 新实例），
 * 锁必须挂在模块级才能跨实例生效：同一订阅源的并发抓取（手动刷新 vs 调度 tick、
 * 并发刷新、tick 重叠）复用同一 Promise，避免 check-then-insert 重复入库窗口。
 */
const inflightRegistry = new Map<string, Promise<FeedFetchResult>>()

export class FeedFetchService {
    /**
     * @param dataSource 可注入的数据源（测试使用内存库）；未提供时使用应用默认数据源
     * @param fullTextQueue 可注入的全文队列（测试使用；默认模块级共享队列）
     */
    constructor(
        private readonly dataSource?: DataSource,
        private readonly fullTextQueue: FullTextQueue = defaultFullTextQueue,
        private readonly fullTextWaitTimeoutMs?: number,
    ) {}

    private async getSource(): Promise<DataSource> {
        return this.dataSource ?? getDataSource()
    }

    /**
     * 抓取单个订阅源并入库（模块级 in-flight 锁）
     *
     * 同一订阅源的跨实例并发调用共享同一抓取任务：手动刷新与调度 tick 重叠、
     * 并发刷新时不会产生重复入库窗口。
     *
     * @param feed 订阅源（内部按需重新加载 proxyConfig 关系，调用方无需预加载）
     * @param options.rss 已解析的 Feed（快速创建订阅时复用，避免重复拉取）
     */
    fetchFeed(feed: Feed, options: { rss?: ParsedFeed } = {}): Promise<FeedFetchResult> {
        const existing = inflightRegistry.get(feed.id)
        if (existing) {
            return existing
        }
        const promise = this.doFetchFeed(feed, options)
        inflightRegistry.set(feed.id, promise)
        // 无论成功失败都释放锁（同时避免 finally 链产生未处理拒绝）
        promise.then(
            () => inflightRegistry.delete(feed.id),
            () => inflightRegistry.delete(feed.id),
        )
        return promise
    }

    private async doFetchFeed(feed: Feed, options: { rss?: ParsedFeed } = {}): Promise<FeedFetchResult> {
        const feedId = feed.id
        const feedTitle = feed.title
        const result: FeedFetchResult = { feedId, feedTitle, ok: false, newArticleCount: 0, skippedCount: 0 }
        let loadedFeed: Feed | null = null
        try {
            const dataSource = await this.getSource()
            const feedRepository = dataSource.getRepository(Feed)
            const articleRepository = dataSource.getRepository(Article)

            // 加载代理配置关系（对齐旧版 proxyConfig 复用）
            loadedFeed = await feedRepository.findOne({
                where: { id: feedId },
                relations: { proxyConfig: true },
            })
            if (!loadedFeed) {
                throw new Error(`订阅源不存在（id: ${feedId}）`)
            }
            const activeFeed = loadedFeed
            const proxyUrl = activeFeed.proxyConfig?.url ?? null

            // 拉取 + 解析（指数退避重试，对齐旧版 maxRetries 语义）
            let parsed: ParsedFeed
            if (options.rss) {
                parsed = options.rss
            } else {
                const maxRetries = Math.min(activeFeed.maxRetries ?? 0, MAX_EFFECTIVE_RETRIES)
                const xml = await retryBackoff(
                    () => fetchUrl(activeFeed.url, { proxyUrl, timeoutMs: FETCH_TIMEOUT_MS, maxBytes: MAX_FEED_XML_BYTES }),
                    {
                        maxRetries,
                        initialInterval: 2 * 1000,
                        maxInterval: 30 * 1000,
                    },
                )
                parsed = await parseFeed(xml)
            }

            // 元信息兜底：title / description / imageUrl 为空时从 Feed 元数据补齐
            const metadataPatch: Partial<Pick<Feed, 'title' | 'description' | 'imageUrl'>> = {}
            if (!activeFeed.title && parsed.title) {
                metadataPatch.title = parsed.title
            }
            if (!activeFeed.description && parsed.description) {
                metadataPatch.description = parsed.description
            }
            if (!activeFeed.imageUrl && isHttpUrl(parsed.imageUrl)) {
                metadataPatch.imageUrl = parsed.imageUrl
            }
            if (Object.keys(metadataPatch).length > 0) {
                await feedRepository.update({ id: feedId }, metadataPatch)
            }

            const items = parsed.items.slice(0, MAX_FEED_ITEMS)
            if (items.length === 0) {
                result.ok = true
                result.skippedCount = 0
                await feedRepository.update({ id: feedId }, { lastFetchedAt: new Date() })
                return result
            }

            // GUID 去重（用户隔离：按 userId + guid 过滤已入库文章；分批查询避免 SQLite 参数上限）
            const guids = items.map((item) => item.guid)
            const existingGuidSet = new Set<string>()
            for (let i = 0; i < guids.length; i += DB_BATCH_SIZE) {
                const chunk = guids.slice(i, i + DB_BATCH_SIZE)
                const existing = await articleRepository.find({
                    where: { userId: activeFeed.userId, guid: In(chunk) },
                    select: { guid: true },
                })
                for (const article of existing) {
                    existingGuidSet.add(article.guid)
                }
            }
            const inputs: ArticleInput[] = items
                .filter((item) => !existingGuidSet.has(item.guid))
                .map((item) => rssItemToArticleInput(item, parsed.author))

            result.skippedCount = items.length - inputs.length
            if (inputs.length === 0) {
                result.ok = true
                await feedRepository.update({ id: feedId }, { lastFetchedAt: new Date() })
                return result
            }

            // 批量入库（分批避免超大事务）
            const articles = inputs.map((input, index) => articleRepository.create({
                ...input,
                userId: activeFeed.userId,
                feedId,
                fullTextStatus: activeFeed.isFullText && index < MAX_FULLTEXT_ARTICLES && input.link ? 'pending' : 'skipped',
            }))
            for (let i = 0; i < articles.length; i += DB_BATCH_SIZE) {
                await articleRepository.save(articles.slice(i, i + DB_BATCH_SIZE))
            }

            // 全文异步抓取：入库后入队，不阻塞订阅源刷新（单进程内存队列，按域名限流/去重/退避）
            if (activeFeed.isFullText) {
                await this.enqueueFullTextJobs(articleRepository, dataSource, articles, proxyUrl)
            }

            // 更新采集状态
            await feedRepository.update({ id: feedId }, { lastFetchedAt: new Date() })

            result.ok = true
            result.newArticleCount = articles.length
            await this.dispatchNormalHooks(dataSource, activeFeed, articles)
            return result
        } catch (error) {
            const message = sanitizeLogText(error instanceof Error ? error.message : String(error), 1024)
            logger.error(`订阅源抓取失败（${sanitizeLogText(feedTitle, 256)}）: ${message}`)
            try {
                const dataSource = await this.getSource()
                await dataSource.getRepository(Feed).update(
                    { id: feedId },
                    { lastErrorAt: new Date(), lastErrorMessage: message },
                )
            } catch (dbError) {
                logger.error(`订阅源失败状态写入异常（id: ${feedId}）:`, dbError)
            }
            result.ok = false
            result.error = message
            await this.dispatchReverseHooks(loadedFeed ?? feed, error)
            return result
        }
    }

    /** 正常 Hook 派发挂点：仅入队不等待执行；任何异常只记日志，不影响抓取结果 */
    private async dispatchNormalHooks(dataSource: DataSource, feed: Feed, articles: Article[]): Promise<void> {
        if (!articles.length) {
            return
        }
        try {
            const hookEngine = new HookEngineService({
                dataSource,
                fullTextQueue: this.fullTextQueue,
                fullTextWaitTimeoutMs: this.fullTextWaitTimeoutMs,
            })
            await hookEngine.triggerHooks(feed, articles)
        } catch (error) {
            logger.error(`Hook 正常派发异常（feed ${sanitizeLogText(feed.id, 120)}）: ${sanitizeLogText(error, 300)}`)
        }
    }

    /** 反转 Hook 派发挂点：不覆盖原错误处理/错误状态字段 */
    private async dispatchReverseHooks(feed: Feed, error: unknown): Promise<void> {
        try {
            const dataSource = await this.getSource()
            const hookEngine = new HookEngineService({ dataSource })
            await hookEngine.reverseTriggerHooks(feed, error)
        } catch (dispatchError) {
            logger.error(`Hook 反转派发异常（feed ${sanitizeLogText(feed.id, 120)}）: ${sanitizeLogText(dispatchError, 300)}`)
        }
    }

    /** 将新入库文章的前 N 篇入队全文抓取；未入队（无效链接/队列已满）回退为 skipped 终态 */
    private async enqueueFullTextJobs(
        articleRepository: Repository<Article>,
        dataSource: DataSource,
        articles: Article[],
        proxyUrl: string | null,
    ): Promise<void> {
        const targets = articles.slice(0, MAX_FULLTEXT_ARTICLES)
        const rejectedIds: string[] = []
        let queued = 0
        for (const article of targets) {
            if (!article.link) {
                continue
            }
            const result = this.fullTextQueue.enqueue({
                dataSource,
                articleId: article.id,
                link: article.link,
                title: article.title,
                proxyUrl,
            })
            if (result === 'rejected') {
                article.fullTextStatus = 'skipped'
                rejectedIds.push(article.id)
            } else {
                queued += 1
            }
        }
        if (rejectedIds.length > 0) {
            await articleRepository.update({ id: In(rejectedIds) }, { fullTextStatus: 'skipped' })
        }
        if (queued > 0) {
            logger.debug(`全文抓取入队 ${queued} 篇（feed ${sanitizeLogText(articles[0]?.feedId ?? '', 120)}）`)
        }
    }
}
