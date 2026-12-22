import { readFileSync } from 'node:fs'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { DataSource } from 'typeorm'
import { FeedFetchService } from './feed-fetch.service'
import { hookQueues } from './hook-queue'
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
const basicRss = readFileSync(new URL('../../test/fixtures/rss/basic-rss.xml', import.meta.url), 'utf-8')

let server: Server
let baseUrl: string
let requests: { url: string, body: unknown }[] = []

function readBody(req: IncomingMessage): Promise<string> {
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
            const parsed = new URL(req.url ?? '/', 'http://127.0.0.1')
            if (parsed.pathname === '/feed.xml') {
                res.writeHead(200, { 'content-type': 'application/rss+xml' })
                res.end(basicRss)
                return
            }
            if (parsed.pathname === '/broken') {
                res.writeHead(500, { 'content-type': 'text/plain' })
                res.end('Internal Server Error')
                return
            }
            if (parsed.pathname === '/hook') {
                let body: unknown = raw
                try {
                    body = raw ? JSON.parse(raw) : undefined
                } catch {
                    body = raw
                }
                requests.push({ url: parsed.pathname, body })
                res.writeHead(200, { 'content-type': 'application/json' })
                res.end(JSON.stringify({ accepted: true }))
                return
            }
            res.writeHead(404, { 'content-type': 'text/plain' })
            res.end('Not Found')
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

const ENV_KEYS = [
    'ALLOW_PRIVATE_FEED_URLS',
    'ALLOW_PRIVATE_FEED_URLS_ALLOW_PRODUCTION',
    'SSRF_ALLOW_PRIVATE_NETWORK',
    'REVERSE_TRIGGER_LIMIT',
    'NODE_ENV',
] as const
let savedEnv: Record<string, string | undefined> = {}

beforeAll(async () => {
    savedEnv = {}
    for (const key of ENV_KEYS) {
        savedEnv[key] = process.env[key]
    }
    process.env.ALLOW_PRIVATE_FEED_URLS = 'true'
    process.env.ALLOW_PRIVATE_FEED_URLS_ALLOW_PRODUCTION = 'true'
    process.env.SSRF_ALLOW_PRIVATE_NETWORK = 'true'
    const started = await startServer()
    server = started.server
    baseUrl = started.baseUrl
})

afterAll(async () => {
    await hookQueues.waitForIdle()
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

describe('FeedFetchService Hook 触发挂点', () => {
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
        await hookQueues.waitForIdle()
        await ds?.destroy()
    })

    async function createHook(
        feed: Feed,
        overrides: Partial<Hook> & { type: Hook['type'] },
    ): Promise<Hook> {
        const repo = ds.getRepository(Hook)
        const hook = repo.create({
            userId: feed.userId,
            name: 'Hook',
            config: {},
            filter: {},
            filterout: {},
            isReversed: false,
            ...overrides,
        })
        hook.feeds = [feed]
        return repo.save(hook)
    }

    it('文章入库后派发正常 Hook，不等待 Hook 完成且结果不被影响', async () => {
        const feedRepo = ds.getRepository(Feed)
        const feed = await feedRepo.save(feedRepo.create({
            userId: 'user-1',
            url: `${baseUrl}/feed.xml`,
            title: 'Hook 测试源',
        }))
        const hook = await createHook(feed, {
            type: 'webhook',
            config: { url: `${baseUrl}/hook`, method: 'POST' },
        })

        const service = new FeedFetchService(ds)
        const result = await service.fetchFeed(feed)
        expect(result.ok).toBe(true)
        expect(result.newArticleCount).toBe(2)

        await hookQueues.waitForIdle()
        expect(requests).toHaveLength(1)
        const payload = requests[0]!.body as Record<string, unknown>[]
        expect(payload).toHaveLength(2)
        expect(payload.map((item) => item.title).sort()).toEqual(['第一篇文章', '第二篇文章'].sort())
        expect(payload[0]).not.toHaveProperty('userId')

        const logs = await ds.getRepository(HookLog).find({ where: { hookId: hook.id } })
        expect(logs).toHaveLength(1)
        expect(logs[0]!.status).toBe('success')
        expect(logs[0]!.type).toBe('webhook')
        expect(logs[0]!.statusCode).toBe(200)

        const freshFeed = await feedRepo.findOneByOrFail({ id: feed.id })
        expect(freshFeed.lastFetchedAt).toBeInstanceOf(Date)
        expect(freshFeed.lastErrorAt).toBeNull()
    })

    it('Hook 执行失败或 SSRF 被拒绝不影响抓取结果与采集状态', async () => {
        const feedRepo = ds.getRepository(Feed)
        const feed = await feedRepo.save(feedRepo.create({
            userId: 'user-1',
            url: `${baseUrl}/feed.xml`,
            title: 'Hook 失败源',
        }))
        const blockedHook = await createHook(feed, {
            type: 'webhook',
            config: { url: 'http://169.254.169.254/latest/meta-data/', method: 'GET' },
        })
        const service = new FeedFetchService(ds)
        const result = await service.fetchFeed(feed)
        await hookQueues.waitForIdle()

        expect(result.ok).toBe(true)
        expect(result.newArticleCount).toBe(2)
        const freshFeed = await feedRepo.findOneByOrFail({ id: feed.id })
        expect(freshFeed.lastFetchedAt).toBeInstanceOf(Date)
        expect(freshFeed.lastErrorAt).toBeNull()
        const log = await ds.getRepository(HookLog).findOneByOrFail({ hookId: blockedHook.id })
        expect(log.status).toBe('fail')
        expect(log.data).toMatchObject({ message: '目标地址被安全策略拒绝' })
    })

    it('跨用户脏关联 Hook 不触发', async () => {
        const feedRepo = ds.getRepository(Feed)
        const feed = await feedRepo.save(feedRepo.create({
            userId: 'user-1',
            url: `${baseUrl}/feed.xml`,
            title: '跨用户源',
        }))
        const hookRepo = ds.getRepository(Hook)
        const otherHook = await hookRepo.save(hookRepo.create({
            userId: 'user-2',
            name: '他人 Hook',
            type: 'webhook',
            config: { url: `${baseUrl}/hook`, method: 'POST' },
        }))
        otherHook.feeds = [feed]
        await hookRepo.save(otherHook)

        const service = new FeedFetchService(ds)
        const result = await service.fetchFeed(feed)
        expect(result.ok).toBe(true)
        await hookQueues.waitForIdle()
        expect(requests).toHaveLength(0)
        expect(await ds.getRepository(HookLog).count()).toBe(0)
    })

    it('抓取失败时写错误状态并派发反转 Hook（仅匹配的 isReversed Hook）', async () => {
        const feedRepo = ds.getRepository(Feed)
        const feed = await feedRepo.save(feedRepo.create({
            userId: 'user-1',
            url: `${baseUrl}/broken`,
            title: '失败反转源',
        }))
        const normalHook = await createHook(feed, {
            type: 'webhook',
            config: { url: `${baseUrl}/hook`, method: 'POST' },
        })
        const reversedHook = await createHook(feed, {
            type: 'webhook',
            config: { url: `${baseUrl}/hook`, method: 'POST' },
            isReversed: true,
        })
        await createHook(feed, {
            type: 'aiSummary',
            config: { type: 'openAI', apiKey: 'sk-test' },
            isReversed: true,
        })

        const previousNodeEnv = process.env.NODE_ENV
        process.env.NODE_ENV = 'production'
        const service = new FeedFetchService(ds)
        const result = await service.fetchFeed(feed)
        await hookQueues.waitForIdle()
        if (previousNodeEnv === undefined) {
            delete process.env.NODE_ENV
        } else {
            process.env.NODE_ENV = previousNodeEnv
        }

        expect(result.ok).toBe(false)
        expect(result.error).toContain('500')
        const freshFeed = await feedRepo.findOneByOrFail({ id: feed.id })
        expect(freshFeed.lastErrorAt).toBeInstanceOf(Date)
        expect(freshFeed.lastErrorMessage).toContain('500')

        expect(requests).toHaveLength(1)
        const payload = requests[0]!.body as Record<string, unknown>
        expect(payload.message).toContain('500')
        expect(payload.feed).toMatchObject({ id: feed.id, title: '失败反转源', url: `${baseUrl}/broken` })
        expect(payload).not.toHaveProperty('stack')

        const logs = await ds.getRepository(HookLog).find({ where: { feedId: feed.id } })
        expect(logs).toHaveLength(1)
        expect(logs[0]!.hookId).toBe(reversedHook.id)
        expect(logs[0]!.type).toBe('webhook')
        expect(logs[0]!.status).toBe('success')
        expect(logs.find((log) => log.hookId === normalHook.id)).toBeUndefined()
    })
})
