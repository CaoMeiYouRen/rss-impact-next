import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { DataSource } from 'typeorm'
import { HookEngineService, hookRequiresFullText, resolveFullTextHookWaitTimeoutMs } from './hook-engine.service'
import { HookQueues } from './hook-queue'
import { FullTextQueue } from './fulltext-queue.service'
import { SnakeCaseNamingStrategy } from '@/server/database/naming-strategy'
import { Article } from '@/server/entities/article.entity'
import { Category } from '@/server/entities/category.entity'
import { CustomQuery } from '@/server/entities/custom-query.entity'
import { DailyCount } from '@/server/entities/daily-count.entity'
import { Feed } from '@/server/entities/feed.entity'
import { Hook } from '@/server/entities/hook.entity'
import { HookLog } from '@/server/entities/hook-log.entity'
import { ProxyConfig } from '@/server/entities/proxy-config.entity'
import { Resource } from '@/server/entities/resource.entity'

const ENTITIES = [Category, Feed, Article, ProxyConfig, Hook, HookLog, CustomQuery, Resource, DailyCount]
const ENV_KEYS = ['SSRF_ALLOW_PRIVATE_NETWORK', 'SSRF_GUARD_ENABLED'] as const

let server: Server
let baseUrl: string
let requests: unknown[] = []
let savedEnv: Record<string, string | undefined> = {}

async function readBody(req: IncomingMessage): Promise<string> {
    return new Promise((resolve, reject) => {
        const chunks: Buffer[] = []
        req.on('data', (chunk: Buffer) => chunks.push(Buffer.from(chunk)))
        req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
        req.on('error', reject)
    })
}

async function startServer(): Promise<{ server: Server, baseUrl: string }> {
    const srv = createServer((req: IncomingMessage, res: ServerResponse) => {
        void (async () => {
            const raw = await readBody(req)
            let body: unknown = raw
            try {
                body = raw ? JSON.parse(raw) : undefined
            } catch {
                body = raw
            }
            requests.push(body)
            res.writeHead(200, { 'content-type': 'application/json' })
            res.end('{"ok":true}')
        })()
    })
    return new Promise((resolve) => {
        srv.listen(0, '127.0.0.1', () => {
            const address = srv.address()
            const port = typeof address === 'object' && address ? address.port : 0
            resolve({ server: srv, baseUrl: `http://127.0.0.1:${port}` })
        })
    })
}

async function waitForRequest(count = 1, timeoutMs = 2000): Promise<void> {
    const deadline = Date.now() + timeoutMs
    while (requests.length < count && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 10))
    }
    expect(requests.length).toBeGreaterThanOrEqual(count)
}

beforeAll(async () => {
    savedEnv = {}
    for (const key of ENV_KEYS) {
        savedEnv[key] = process.env[key]
    }
    process.env.SSRF_ALLOW_PRIVATE_NETWORK = 'true'
    process.env.SSRF_GUARD_ENABLED = 'true'
    const started = await startServer()
    server = started.server
    baseUrl = started.baseUrl
})

afterAll(async () => {
    server.closeAllConnections?.()
    await new Promise<void>((resolve) => server.close(() => resolve()))
    for (const key of ENV_KEYS) {
        const value = savedEnv[key]
        if (value === undefined) {
            delete process.env[key]
        } else {
            process.env[key] = value
        }
    }
})

describe('Hook 全文等待与超时回退', () => {
    let ds: DataSource

    beforeEach(async () => {
        requests = []
        ds = new DataSource({
            type: 'better-sqlite3',
            database: ':memory:',
            namingStrategy: new SnakeCaseNamingStrategy(),
            synchronize: true,
            entities: ENTITIES,
        })
        await ds.initialize()
    })

    afterEach(async () => {
        await ds?.destroy()
    })

    async function createFixture(status: string): Promise<{ feed: Feed, article: Article, hook: Hook }> {
        const feedRepo = ds.getRepository(Feed)
        const articleRepo = ds.getRepository(Article)
        const hookRepo = ds.getRepository(Hook)
        const feed = await feedRepo.save(feedRepo.create({
            userId: 'user-1',
            url: 'https://example.com/feed.xml',
            title: '全文源',
            isFullText: true,
        }))
        const article = await articleRepo.save(articleRepo.create({
            userId: 'user-1',
            feedId: feed.id,
            guid: 'fulltext-guid-1',
            title: '全文文章',
            link: 'https://example.com/post/1',
            content: '<p>RSS 原始内容</p>',
            contentSnippet: 'RSS 原始内容',
            fullTextStatus: status,
        }))
        const hook = await hookRepo.save(hookRepo.create({
            userId: 'user-1',
            name: '全文 Webhook',
            type: 'webhook',
            config: { url: `${baseUrl}/webhook`, method: 'POST' },
            filter: {},
            filterout: {},
            feeds: [feed],
        }))
        return { feed, article, hook }
    }

    it('依赖全文 Hook 等待队列完成后触发，载荷为全文内容', async () => {
        const { feed, article } = await createFixture('pending')
        const queues = new HookQueues()
        const queue = new FullTextQueue({
            config: { concurrency: 2, domainConcurrency: 1, domainIntervalMs: 0, maxAttempts: 1, retryBaseMs: 5, maxRetryDelayMs: 50, maxPending: 10 },
            processor: async (job) => {
                await new Promise((resolve) => setTimeout(resolve, 30))
                await ds.getRepository(Article).update({ id: job.articleId }, {
                    content: '<p>完整全文内容</p>',
                    contentSnippet: '完整全文内容',
                    fullTextStatus: 'fetched',
                    fullTextSource: 'static',
                    fullTextScore: 88,
                })
            },
        })
        queue.enqueue({ dataSource: ds, articleId: article.id, link: article.link!, title: article.title })
        const engine = new HookEngineService({ dataSource: ds, queues, fullTextQueue: queue, fullTextWaitTimeoutMs: 500 })
        await engine.triggerHooks(feed, [article])
        await waitForRequest(1)
        const payload = requests[0] as Record<string, unknown>[]
        expect(payload[0]?.content).toContain('完整全文内容')
        expect(payload[0]?.fullTextStatus).toBe('fetched')
        expect(payload[0]?.fullTextSource).toBe('static')
        await queue.waitForIdle()
        await queues.waitForIdle()
    })

    it('等待超时回退 RSS 原文并标注 fallback/rss，Hook 只触发一次', async () => {
        const { feed, article } = await createFixture('pending')
        const queues = new HookQueues()
        const queue = new FullTextQueue({
            config: { concurrency: 2, domainConcurrency: 1, domainIntervalMs: 0, maxAttempts: 1, retryBaseMs: 5, maxRetryDelayMs: 50, maxPending: 10 },
            processor: async (job) => {
                await new Promise((resolve) => setTimeout(resolve, 200))
                await ds.getRepository(Article).update({ id: job.articleId }, {
                    content: '<p>稍后完成的全文内容</p>',
                    fullTextStatus: 'fetched',
                    fullTextSource: 'static',
                    fullTextScore: 80,
                })
            },
        })
        queue.enqueue({ dataSource: ds, articleId: article.id, link: article.link!, title: article.title })
        const engine = new HookEngineService({ dataSource: ds, queues, fullTextQueue: queue, fullTextWaitTimeoutMs: 30 })
        await engine.triggerHooks(feed, [article])
        await waitForRequest(1)
        const payload = requests[0] as Record<string, unknown>[]
        expect(payload[0]?.content).toBe('<p>RSS 原始内容</p>')
        expect(payload[0]?.fullTextStatus).toBe('fallback')
        expect(payload[0]?.fullTextSource).toBe('rss')
        expect(payload[0]?.fullTextScore).toBeNull()
        expect(requests).toHaveLength(1)
        const saved = await ds.getRepository(Article).findOneByOrFail({ id: article.id })
        expect(saved.fullTextStatus).toBe('fallback')
        expect(saved.fullTextSource).toBe('rss')
        await queue.waitForIdle()
        const finalArticle = await ds.getRepository(Article).findOneByOrFail({ id: article.id })
        expect(finalArticle.fullTextStatus).toBe('fetched')
        expect(finalArticle.fullTextSource).toBe('static')
        expect(requests).toHaveLength(1)
    })

    it('同一 feed 同时存在非依赖与依赖 Hook：非依赖先触发，依赖等待全文', async () => {
        const { feed, article } = await createFixture('pending')
        const hookRepo = ds.getRepository(Hook)
        await hookRepo.save(hookRepo.create({
            userId: 'user-1',
            name: '下载 Hook',
            type: 'download',
            config: { suffixes: '.zip' },
            filter: {},
            filterout: {},
            feeds: [feed],
        }))
        const labels: string[] = []
        let resolveWait: ((result: 'completed') => void) | undefined
        const engine = new HookEngineService({
            dataSource: ds,
            queues: {
                addHook: (_task: () => Promise<unknown>, options?: { label?: string }) => {
                    labels.push(options?.label ?? '')
                    return Promise.resolve()
                },
            } as unknown as HookQueues,
            fullTextQueue: {
                waitForArticles: () => new Promise<'completed'>((resolve) => {
                    resolveWait = resolve
                }),
            },
            fullTextWaitTimeoutMs: 500,
        })
        await engine.triggerHooks(feed, [article])
        await new Promise((resolve) => setTimeout(resolve, 10))
        expect(labels.some((label) => label.startsWith('hook:download:'))).toBe(true)
        expect(labels.some((label) => label.startsWith('hook:webhook:'))).toBe(false)
        resolveWait?.('completed')
        const deadline = Date.now() + 500
        while (!labels.some((label) => label.startsWith('hook:webhook:')) && Date.now() < deadline) {
            await new Promise((resolve) => setTimeout(resolve, 5))
        }
        expect(labels.some((label) => label.startsWith('hook:webhook:'))).toBe(true)
    })

    it('非全文依赖 Hook 保持即时触发，不调用全文等待', async () => {
        const { feed, article, hook } = await createFixture('pending')
        const hookRepo = ds.getRepository(Hook)
        await hookRepo.delete({ id: hook.id })
        await hookRepo.save(hookRepo.create({
            userId: 'user-1',
            name: '下载 Hook',
            type: 'download',
            config: { suffixes: '.zip' },
            filter: {},
            filterout: {},
            feeds: [feed],
        }))
        let waitCalled = false
        const queues = new HookQueues()
        const engine = new HookEngineService({
            dataSource: ds,
            queues,
            fullTextQueue: {
                waitForArticles: () => {
                    waitCalled = true
                    return Promise.resolve('completed')
                },
            },
            fullTextWaitTimeoutMs: 500,
        })
        await engine.triggerHooks(feed, [article])
        await queues.waitForIdle()
        expect(waitCalled).toBe(false)
    })

    it('全文依赖类型与超时配置解析', () => {
        expect(hookRequiresFullText('regular')).toBe(true)
        expect(hookRequiresFullText('aiSummary')).toBe(true)
        expect(hookRequiresFullText('webhook')).toBe(true)
        expect(hookRequiresFullText('notification')).toBe(true)
        expect(hookRequiresFullText('download')).toBe(false)
        expect(hookRequiresFullText('bitTorrent')).toBe(false)
        expect(resolveFullTextHookWaitTimeoutMs({})).toBe(15000)
        expect(resolveFullTextHookWaitTimeoutMs({ FULLTEXT_HOOK_WAIT_TIMEOUT_MS: '2500' })).toBe(2500)
        expect(resolveFullTextHookWaitTimeoutMs({ FULLTEXT_HOOK_WAIT_TIMEOUT_MS: '0' })).toBe(15000)
        expect(resolveFullTextHookWaitTimeoutMs({ FULLTEXT_HOOK_WAIT_TIMEOUT_MS: '9999999999999' })).toBe(2147483647)
    })
})
