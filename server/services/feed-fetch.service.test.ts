process.env.ALLOW_PRIVATE_FEED_URLS = 'true'
import { readFileSync } from 'node:fs'
import { createServer, type Server, type IncomingMessage, type ServerResponse } from 'node:http'
import { describe, it, expect, afterAll, beforeAll } from 'vitest'
import { DataSource } from 'typeorm'
import { FeedFetchService } from './feed-fetch.service'
import { FullTextQueue } from './fulltext-queue.service'
import { FeedSchedulerService } from './feed-scheduler.service'
import { SnakeCaseNamingStrategy } from '@/server/database/naming-strategy'
import { Category } from '@/server/entities/category.entity'
import { Feed } from '@/server/entities/feed.entity'
import { Article } from '@/server/entities/article.entity'
import { ProxyConfig } from '@/server/entities/proxy-config.entity'
import { Hook } from '@/server/entities/hook.entity'
import { HookLog } from '@/server/entities/hook-log.entity'
import { CustomQuery } from '@/server/entities/custom-query.entity'
import { Resource } from '@/server/entities/resource.entity'
import { DailyCount } from '@/server/entities/daily-count.entity'

let ds: DataSource
let server: Server
let baseUrl: string

const basicRss = readFileSync(new URL('../../test/fixtures/rss/basic-rss.xml', import.meta.url), 'utf-8')
const articleHtml = readFileSync(new URL('../../test/fixtures/html/article-page.html', import.meta.url), 'utf-8')

function createFastFullTextQueue(): FullTextQueue {
    return new FullTextQueue({
        config: {
            concurrency: 5,
            domainConcurrency: 2,
            domainIntervalMs: 0,
            maxAttempts: 2,
            retryBaseMs: 5,
            maxRetryDelayMs: 50,
            maxPending: 100,
        },
    })
}

function startServer(): Promise<{ server: Server, baseUrl: string }> {
    const srv = createServer((req: IncomingMessage, res: ServerResponse) => {
        const url = req.url ?? ''
        if (url === '/feed.xml') {
            res.writeHead(200, { 'content-type': 'application/rss+xml' })
            res.end(basicRss)
            return
        }
        if (url === '/fulltext.xml') {
            const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>全文测试源</title>
    <link>${baseUrl}</link>
    <description>全文测试源</description>
    <item>
      <title>全文文章</title>
      <link>${baseUrl}/article/1</link>
      <guid>${baseUrl}/article/1</guid>
      <description>短摘要</description>
    </item>
  </channel>
</rss>`
            res.writeHead(200, { 'content-type': 'application/rss+xml' })
            res.end(xml)
            return
        }
        if (url === '/slow-fulltext.xml') {
            const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>慢全文源</title>
    <link>${baseUrl}</link>
    <description>慢全文源</description>
    <item>
      <title>慢全文文章</title>
      <link>${baseUrl}/slow-article</link>
      <guid>${baseUrl}/slow-article</guid>
      <description>短摘要</description>
    </item>
  </channel>
</rss>`
            res.writeHead(200, { 'content-type': 'application/rss+xml' })
            res.end(xml)
            return
        }
        if (url === '/slow-article') {
            setTimeout(() => {
                res.writeHead(200, { 'content-type': 'text/html' })
                res.end(articleHtml)
            }, 1200)
            return
        }
        if (url === '/login-wall.xml') {
            const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>登录墙源</title>
    <link>${baseUrl}</link>
    <description>登录墙源</description>
    <item>
      <title>登录墙文章</title>
      <link>${baseUrl}/login-wall</link>
      <guid>${baseUrl}/login-wall</guid>
      <description>原文摘要内容</description>
    </item>
  </channel>
</rss>`
            res.writeHead(200, { 'content-type': 'application/rss+xml' })
            res.end(xml)
            return
        }
        if (url === '/login-wall') {
            res.writeHead(200, { 'content-type': 'text/html' })
            res.end('<html><body><article><p>请先登录后阅读全文。</p></article></body></html>')
            return
        }
        if (url === '/hash.xml') {
            const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>哈希兜底源</title>
    <link>${baseUrl}</link>
    <description>哈希兜底源</description>
    <item>
      <title>无标识文章</title>
      <description>只有描述没有链接的文章内容</description>
      <pubDate>Fri, 15 Aug 2026 08:00:00 GMT</pubDate>
    </item>
  </channel>
</rss>`
            res.writeHead(200, { 'content-type': 'application/rss+xml' })
            res.end(xml)
            return
        }
        if (url === '/article/1') {
            res.writeHead(200, { 'content-type': 'text/html' })
            res.end(articleHtml)
            return
        }
        if (url === '/broken') {
            res.writeHead(500, { 'content-type': 'text/plain' })
            res.end('Internal Server Error')
            return
        }
        res.writeHead(404, { 'content-type': 'text/plain' })
        res.end('Not Found')
    })
    return new Promise((resolve) => {
        srv.listen(0, '127.0.0.1', () => {
            const address = srv.address()
            const port = typeof address === 'object' && address ? address.port : 0
            resolve({ server: srv, baseUrl: `http://127.0.0.1:${port}` })
        })
    })
}

beforeAll(async () => {
    ds = new DataSource({
        type: 'better-sqlite3',
        database: ':memory:',
        namingStrategy: new SnakeCaseNamingStrategy(),
        synchronize: true,
        entities: [Category, Feed, Article, ProxyConfig, Hook, HookLog, CustomQuery, Resource, DailyCount],
    })
    await ds.initialize()
    const setup = await startServer()
    server = setup.server
    baseUrl = setup.baseUrl
})

afterAll(async () => {
    await new Promise((resolve) => server.close(resolve))
    await ds?.destroy()
})

describe('FeedFetchService', () => {
    it('主链路：拉取 → 解析 → 入库 → 更新采集状态', async () => {
        const feedRepo = ds.getRepository(Feed)
        const articleRepo = ds.getRepository(Article)
        const feed = await feedRepo.save(feedRepo.create({
            userId: 'user-1',
            url: `${baseUrl}/feed.xml`,
            title: '测试源',
        }))

        const service = new FeedFetchService(ds)
        const result = await service.fetchFeed(feed)

        expect(result.ok).toBe(true)
        expect(result.newArticleCount).toBe(2)
        expect(result.skippedCount).toBe(0)

        // 文章入库且字段正确
        const articles = await articleRepo.find()
        expect(articles).toHaveLength(2)
        const first = articles.find((a) => a.guid === 'https://example.com/posts/1')
        expect(first?.userId).toBe('user-1')
        expect(first?.feedId).toBe(feed.id)
        expect(first?.title).toBe('第一篇文章')
        expect(first?.content).toBe('<p>这是正文内容 <b>加粗</b></p>')
        expect(first?.enclosureUrl).toBe('https://example.com/files/1.torrent')
        expect(first?.fullTextStatus).toBe('skipped')
        expect(first?.fullTextSource).toBeNull()
        expect(first?.fullTextScore).toBeNull()

        // 采集状态更新
        const updated = await feedRepo.findOneBy({ id: feed.id })
        expect(updated?.lastFetchedAt).toBeInstanceOf(Date)
        expect(updated?.description).toBe('用于单元测试的示例订阅源')
        expect(updated?.imageUrl).toBe('https://example.com/logo.png')
    })

    it('GUID 去重：重复抓取不重复入库', async () => {
        const feedRepo = ds.getRepository(Feed)
        const articleRepo = ds.getRepository(Article)
        const feed = await feedRepo.save(feedRepo.create({
            userId: 'user-2',
            url: `${baseUrl}/feed.xml`,
            title: '去重源',
        }))

        const service = new FeedFetchService(ds)
        const first = await service.fetchFeed(feed)
        expect(first.newArticleCount).toBe(2)

        const second = await service.fetchFeed(feed)
        expect(second.ok).toBe(true)
        expect(second.newArticleCount).toBe(0)
        expect(second.skippedCount).toBe(2)

        const count = await articleRepo.count({ where: { userId: 'user-2' } })
        expect(count).toBe(2)
    })

    it('失败链路：记录 lastErrorAt / lastErrorMessage', async () => {
        const feedRepo = ds.getRepository(Feed)
        const feed = await feedRepo.save(feedRepo.create({
            userId: 'user-1',
            url: `${baseUrl}/broken`,
            title: '坏源',
        }))

        const service = new FeedFetchService(ds)
        const result = await service.fetchFeed(feed)

        expect(result.ok).toBe(false)
        expect(result.error).toContain('500')

        const updated = await feedRepo.findOneBy({ id: feed.id })
        expect(updated?.lastErrorAt).toBeInstanceOf(Date)
        expect(updated?.lastErrorMessage).toContain('500')
    })

    it('全文抓取：isFullText=true 时用抓取正文填充 content', async () => {
        const feedRepo = ds.getRepository(Feed)
        const articleRepo = ds.getRepository(Article)
        const feed = await feedRepo.save(feedRepo.create({
            userId: 'user-1',
            url: `${baseUrl}/fulltext.xml`,
            title: '全文源',
            isFullText: true,
        }))

        const queue = createFastFullTextQueue()
        const service = new FeedFetchService(ds, queue)
        const result = await service.fetchFeed(feed)
        expect(result.ok).toBe(true)
        expect(result.newArticleCount).toBe(1)
        await queue.waitForIdle()

        const article = await articleRepo.findOneBy({ feedId: feed.id })
        expect(article?.content).toContain('第一段正文内容')
        expect(article?.content).not.toContain('<script')
        // 全文中的 meta 信息兜底
        expect(article?.author).toBe('全文作者')
        expect(article?.summary).toBe('全文摘要描述')
        expect(article?.contentSnippet).toContain('第一段正文内容')
        expect(article?.fullTextStatus).toBe('fetched')
        expect(article?.fullTextSource).toBe('static')
        expect(article?.fullTextScore).toBeGreaterThanOrEqual(60)
    })

    it('全文异步：慢全文不阻塞 fetchFeed 返回，完成后写回正文', async () => {
        const feedRepo = ds.getRepository(Feed)
        const articleRepo = ds.getRepository(Article)
        const feed = await feedRepo.save(feedRepo.create({
            userId: 'user-1',
            url: `${baseUrl}/slow-fulltext.xml`,
            title: '慢全文源',
            isFullText: true,
        }))

        const queue = createFastFullTextQueue()
        const service = new FeedFetchService(ds, queue)
        const startedAt = Date.now()
        const result = await service.fetchFeed(feed)
        const elapsedMs = Date.now() - startedAt
        expect(result.ok).toBe(true)
        expect(result.newArticleCount).toBe(1)
        expect(elapsedMs).toBeLessThan(800)

        const pendingArticle = await articleRepo.findOneBy({ feedId: feed.id })
        expect(pendingArticle?.content).toBe('短摘要')
        expect(pendingArticle?.fullTextStatus).toBe('pending')

        await queue.waitForIdle()
        const updated = await articleRepo.findOneBy({ feedId: feed.id })
        expect(updated?.content).toContain('第一段正文内容')
        expect(updated?.fullTextStatus).toBe('fetched')
        expect(updated?.fullTextSource).toBe('static')
    })

    it('全文入队边界：无效链接记 skipped；队列已满/超出 50 篇不滞留 pending', async () => {
        const feedRepo = ds.getRepository(Feed)
        const articleRepo = ds.getRepository(Article)
        const { parseFeed } = await import('@/lib/rss/parser')

        // 无效协议链接（ftp）不入队 -> skipped
        const ftpFeed = await feedRepo.save(feedRepo.create({
            userId: 'user-1',
            url: 'https://unused.invalid/ftp.xml',
            title: 'FTP 源',
            isFullText: true,
        }))
        const ftpParsed = await parseFeed(`<?xml version="1.0"?><rss version="2.0"><channel><title>ftp</title><link>${baseUrl}</link><description>ftp</description><item><title>FTP 文章</title><link>ftp://example.com/file</link><guid>ftp-item-1</guid><description>摘要</description></item></channel></rss>`)
        const ftpQueue = createFastFullTextQueue()
        const ftpService = new FeedFetchService(ds, ftpQueue)
        expect((await ftpService.fetchFeed(ftpFeed, { rss: ftpParsed })).ok).toBe(true)
        await ftpQueue.waitForIdle()
        const ftpArticle = await articleRepo.findOneBy({ feedId: ftpFeed.id })
        expect(ftpArticle?.fullTextStatus).toBe('skipped')

        // 队列容量已满：被拒绝的文章回退 skipped，已入队文章保持 pending 直至队列处理
        const fullFeed = await feedRepo.save(feedRepo.create({
            userId: 'user-1',
            url: 'https://unused.invalid/queue-full.xml',
            title: '队列满源',
            isFullText: true,
        }))
        const fullParsed = await parseFeed(`<?xml version="1.0"?><rss version="2.0"><channel><title>full</title><link>${baseUrl}</link><description>full</description>
<item><title>容量一</title><link>${baseUrl}/queue/1</link><guid>queue-1</guid><description>摘要一</description></item>
<item><title>容量二</title><link>${baseUrl}/queue/2</link><guid>queue-2</guid><description>摘要二</description></item></channel></rss>`)
        const fullQueue = new FullTextQueue({
            config: { concurrency: 5, domainConcurrency: 2, domainIntervalMs: 0, maxAttempts: 1, retryBaseMs: 5, maxRetryDelayMs: 50, maxPending: 1 },
            processor: async () => {
                await new Promise((resolve) => setTimeout(resolve, 30))
            },
        })
        const fullService = new FeedFetchService(ds, fullQueue)
        expect((await fullService.fetchFeed(fullFeed, { rss: fullParsed })).ok).toBe(true)
        const fullArticles = await articleRepo.find({ where: { feedId: fullFeed.id } })
        expect(fullArticles.map((item) => item.fullTextStatus).sort()).toEqual(['pending', 'skipped'])
        await fullQueue.waitForIdle()

        // 单次最多入队前 50 篇：第 51/52 篇保持 skipped
        const manyFeed = await feedRepo.save(feedRepo.create({
            userId: 'user-1',
            url: 'https://unused.invalid/many.xml',
            title: '多文章源',
            isFullText: true,
        }))
        const items = Array.from({ length: 52 }, (_, index) => `<item><title>文章${index}</title><link>${baseUrl}/many/${index}</link><guid>many-${index}</guid><description>摘要${index}</description></item>`).join('')
        const manyParsed = await parseFeed(`<?xml version="1.0"?><rss version="2.0"><channel><title>many</title><link>${baseUrl}</link><description>many</description>${items}</channel></rss>`)
        const manyQueue = new FullTextQueue({
            config: { concurrency: 5, domainConcurrency: 2, domainIntervalMs: 0, maxAttempts: 1, retryBaseMs: 5, maxRetryDelayMs: 50, maxPending: 100 },
            processor: async () => {
                await new Promise((resolve) => setTimeout(resolve, 30))
            },
        })
        const manyService = new FeedFetchService(ds, manyQueue)
        expect((await manyService.fetchFeed(manyFeed, { rss: manyParsed })).ok).toBe(true)
        const manyArticles = await articleRepo.find({ where: { feedId: manyFeed.id } })
        expect(manyArticles.filter((item) => item.fullTextStatus === 'pending')).toHaveLength(50)
        expect(manyArticles.filter((item) => item.fullTextStatus === 'skipped')).toHaveLength(2)
        await manyQueue.waitForIdle()
    })

    it('全文抓取失败时保留原文并继续入库', async () => {
        const feedRepo = ds.getRepository(Feed)
        const articleRepo = ds.getRepository(Article)
        // item link 指向本地 404 页面；直接传入已解析 RSS，避免依赖 feed.url 可访问
        const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel><title>失败源</title><link>${baseUrl}</link><description>失败源</description>
<item><title>抓不到全文</title><link>${baseUrl}/missing-page</link><guid>${baseUrl}/missing-page</guid><description>原文内容</description></item>
</channel></rss>`
        const feed = await feedRepo.save(feedRepo.create({
            userId: 'user-1',
            url: 'https://unused.invalid/feed.xml',
            title: '全文失败源',
            isFullText: true,
        }))

        const { parseFeed } = await import('@/lib/rss/parser')
        const parsed = await parseFeed(xml)
        const queue = createFastFullTextQueue()
        const service = new FeedFetchService(ds, queue)
        const result = await service.fetchFeed(feed, { rss: parsed })
        expect(result.ok).toBe(true)
        await queue.waitForIdle()

        const article = await articleRepo.findOneBy({ feedId: feed.id })
        expect(article?.content).toBe('原文内容')
        expect(article?.fullTextStatus).toBe('failed')
        expect(article?.fullTextSource).toBe('rss')
        expect(article?.fullTextScore).toBeNull()
    })

    it('全文抓取质量不足（登录墙）时保留 RSS 原文', async () => {
        const feedRepo = ds.getRepository(Feed)
        const articleRepo = ds.getRepository(Article)
        const feed = await feedRepo.save(feedRepo.create({
            userId: 'user-1',
            url: `${baseUrl}/login-wall.xml`,
            title: '登录墙源',
            isFullText: true,
        }))

        const queue = createFastFullTextQueue()
        const service = new FeedFetchService(ds, queue)
        const result = await service.fetchFeed(feed)
        expect(result.ok).toBe(true)
        await queue.waitForIdle()

        const article = await articleRepo.findOneBy({ feedId: feed.id })
        expect(article?.content).toBe('原文摘要内容')
        expect(article?.content).not.toContain('请先登录')
        expect(article?.fullTextStatus).toBe('fallback')
        expect(article?.fullTextSource).toBe('rss')
        expect(article?.fullTextScore).toBeGreaterThanOrEqual(0)
    })

    it('内容哈希兜底：无 URL 标识的文章重复抓取不重复入库', async () => {
        const feedRepo = ds.getRepository(Feed)
        const articleRepo = ds.getRepository(Article)
        const feed = await feedRepo.save(feedRepo.create({
            userId: 'user-3',
            url: `${baseUrl}/hash.xml`,
            title: '哈希源',
        }))

        const service = new FeedFetchService(ds)
        const first = await service.fetchFeed(feed)
        expect(first.newArticleCount).toBe(1)
        const article = await articleRepo.findOneBy({ feedId: feed.id })
        expect(article?.guid).toMatch(/^hash:/)

        const second = await service.fetchFeed(feed)
        expect(second.newArticleCount).toBe(0)
        expect(second.skippedCount).toBe(1)
        expect(await articleRepo.count({ where: { feedId: feed.id } })).toBe(1)
    })

    it('跨实例并发抓取同一订阅源：共享抓取任务防重复入库', async () => {
        const feedRepo = ds.getRepository(Feed)
        const articleRepo = ds.getRepository(Article)
        const feed = await feedRepo.save(feedRepo.create({
            userId: 'user-6',
            url: `${baseUrl}/feed.xml`,
            title: '并发源',
        }))

        // 两个独立实例并发抓取（模拟手动刷新与调度 tick 重叠的跨实例场景）
        const serviceA = new FeedFetchService(ds)
        const serviceB = new FeedFetchService(ds)
        const [resultA, resultB] = await Promise.all([
            serviceA.fetchFeed(feed),
            serviceB.fetchFeed(feed),
        ])

        // 模块级注册表保证共享同一抓取任务
        expect(resultA).toBe(resultB)
        expect(resultA.ok).toBe(true)
        // 只入库一次，无重复窗口
        const count = await articleRepo.count({ where: { feedId: feed.id } })
        expect(count).toBe(2)
    })

    it('标题兜底：创建时未提供标题，抓取后从 Feed 元数据填充', async () => {
        const feedRepo = ds.getRepository(Feed)
        const feed = await feedRepo.save(feedRepo.create({
            userId: 'user-7',
            url: `${baseUrl}/feed.xml`,
            title: '',
        }))

        const service = new FeedFetchService(ds)
        const result = await service.fetchFeed(feed)
        expect(result.ok).toBe(true)

        const updated = await feedRepo.findOneBy({ id: feed.id })
        expect(updated?.title).toBe('测试订阅源')
    })
})

describe('FeedSchedulerService', () => {
    let schedulerDs: DataSource

    beforeAll(async () => {
        // 独立内存库，避免与 FeedFetchService 测试的数据互相污染
        schedulerDs = new DataSource({
            type: 'better-sqlite3',
            database: ':memory:',
            namingStrategy: new SnakeCaseNamingStrategy(),
            synchronize: true,
            entities: [Category, Feed, Article, ProxyConfig, Hook, HookLog, CustomQuery, Resource, DailyCount],
        })
        await schedulerDs.initialize()
    })

    afterAll(async () => {
        await schedulerDs?.destroy()
    })

    it('isDue：未抓取到期、刚抓取未到期、超间隔到期、禁用不到期', () => {
        const scheduler = new FeedSchedulerService({ dataSource: schedulerDs })
        const now = new Date('2026-08-16T12:00:00.000Z')
        const base = { isEnabled: true, cron: 'EVERY_10_MINUTES', lastFetchedAt: null as Date | null }

        expect(scheduler.isDue({ ...base, lastFetchedAt: null }, now)).toBe(true)
        expect(scheduler.isDue({ ...base, lastFetchedAt: new Date('2026-08-16T11:55:00.000Z') }, now)).toBe(false)
        expect(scheduler.isDue({ ...base, lastFetchedAt: new Date('2026-08-16T11:40:00.000Z') }, now)).toBe(true)
        expect(scheduler.isDue({ ...base, isEnabled: false, lastFetchedAt: null }, now)).toBe(false)
    })

    it('fetchAllDue：仅抓取到期订阅源并汇总统计', async () => {
        const feedRepo = schedulerDs.getRepository(Feed)
        const articleRepo = schedulerDs.getRepository(Article)
        // 到期源（从未抓取）
        const dueFeed = await feedRepo.save(feedRepo.create({
            userId: 'user-4',
            url: `${baseUrl}/feed.xml`,
            title: '到期源',
        }))
        // 未到期源（刚抓取过）
        await feedRepo.save(feedRepo.create({
            userId: 'user-4',
            url: `${baseUrl}/feed.xml`,
            title: '未到期源',
            lastFetchedAt: new Date(),
        }))

        const scheduler = new FeedSchedulerService({ dataSource: schedulerDs })
        const stats = await scheduler.fetchAllDue()

        expect(stats.total).toBe(2)
        expect(stats.dueCount).toBe(1)
        expect(stats.successCount).toBe(1)
        expect(stats.failedCount).toBe(0)
        expect(stats.newArticleCount).toBe(2)

        const dueArticles = await articleRepo.count({ where: { feedId: dueFeed.id } })
        expect(dueArticles).toBe(2)
    })

    it('fetchAllDue：失败订阅源计入 failedCount 与错误明细', async () => {
        const feedRepo = schedulerDs.getRepository(Feed)
        await feedRepo.save(feedRepo.create({
            userId: 'user-5',
            url: `${baseUrl}/broken`,
            title: '失败源',
        }))

        const scheduler = new FeedSchedulerService({ dataSource: schedulerDs })
        const stats = await scheduler.fetchAllDue()

        expect(stats.dueCount).toBe(1)
        expect(stats.failedCount).toBe(1)
        expect(stats.errors[0]).toBeDefined()
        expect(stats.errors[0]!.feedTitle).toBe('失败源')
        expect(stats.errors[0]!.message).toContain('500')
    })
})
