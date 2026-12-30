import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { DataSource } from 'typeorm'
import { HookEngineService, serializeArticleForHook, serializeFeedSummary } from './hook-engine.service'
import { HookLogService } from './hook-log.service'
import { HookQueues } from './hook-queue'
import { REDACTED_VALUE } from './hook-log-sanitize'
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

interface RecordedRequest {
    method: string
    url: string
    headers: IncomingMessage['headers']
    body: unknown
}

let server: Server
let baseUrl: string
let requests: RecordedRequest[] = []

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
            let body: unknown = raw
            try {
                body = raw ? JSON.parse(raw) : undefined
            } catch {
                body = raw
            }
            const parsed = new URL(req.url ?? '/', 'http://127.0.0.1')
            requests.push({
                method: req.method ?? '',
                url: parsed.pathname + parsed.search,
                headers: req.headers,
                body,
            })
            if (parsed.pathname === '/webhook') {
                res.writeHead(200, { 'content-type': 'application/json', 'x-response': 'ok' })
                res.end(JSON.stringify({ ok: true, token: 'server-secret', echo: body }))
                return
            }
            if (parsed.pathname === '/webhook-fail') {
                res.writeHead(502, 'Bad Gateway', { 'content-type': 'application/json' })
                res.end(JSON.stringify({ error: 'bad', token: 'upstream-secret' }))
                return
            }
            if (parsed.pathname === '/v1/chat/completions') {
                res.writeHead(200, { 'content-type': 'application/json' })
                res.end(JSON.stringify({ choices: [{ message: { content: 'AI 摘要结果' } }] }))
                return
            }
            if (parsed.pathname === '/forward') {
                if (parsed.searchParams.get('fail') === '1') {
                    res.writeHead(503, 'Service Unavailable', { 'content-type': 'application/json' })
                    res.end(JSON.stringify({ error: 'remote fail', token: 'remote-secret' }))
                    return
                }
                res.writeHead(200, { 'content-type': 'application/json' })
                res.end(JSON.stringify({ forwarded: true, body }))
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
    'SSRF_ALLOW_PRIVATE_NETWORK',
    'REVERSE_TRIGGER_LIMIT',
    'NODE_ENV',
] as const
let savedEnv: Record<string, string | undefined> = {}

beforeAll(async () => {
    const started = await startServer()
    server = started.server
    baseUrl = started.baseUrl
})

afterAll(async () => {
    server.closeAllConnections?.()
    await new Promise<void>((resolve) => server.close(() => resolve()))
})

describe('HookEngineService', () => {
    let ds: DataSource
    let queues: HookQueues
    let engine: HookEngineService

    beforeEach(async () => {
        savedEnv = {}
        for (const key of ENV_KEYS) {
            savedEnv[key] = process.env[key]
            delete process.env[key]
        }
        process.env.SSRF_ALLOW_PRIVATE_NETWORK = 'true'
        requests = []
        ds = new DataSource({
            type: 'better-sqlite3',
            database: ':memory:',
            namingStrategy: new SnakeCaseNamingStrategy(),
            synchronize: true,
            entities: ENTITIES,
        })
        await ds.initialize()
        queues = new HookQueues({
            hookLimitMax: 2,
            notificationLimitMax: 2,
            downloadLimitMax: 1,
            aiLimitMax: 1,
            bitTorrentLimitMax: 1,
        })
        engine = new HookEngineService({ dataSource: ds, queues })
    })

    afterEach(async () => {
        await queues?.waitForIdle()
        await ds?.destroy()
        for (const key of ENV_KEYS) {
            const value = savedEnv[key]
            if (value === undefined) {
                delete process.env[key]
            } else {
                process.env[key] = value
            }
        }
    })

    async function createFeed(userId = 'user-1'): Promise<Feed> {
        const repo = ds.getRepository(Feed)
        return repo.save(repo.create({
            userId,
            url: 'https://example.com/feed.xml',
            title: '测试订阅源',
            description: '描述',
        }))
    }

    async function createHook(
        feed: Feed,
        overrides: Partial<Hook> & { type: Hook['type'] },
    ): Promise<Hook> {
        const repo = ds.getRepository(Hook)
        const hook = repo.create({
            userId: feed.userId,
            name: '测试 Hook',
            config: {},
            filter: {},
            filterout: {},
            isReversed: false,
            ...overrides,
        })
        hook.feeds = [feed]
        return repo.save(hook)
    }

    async function createArticle(feed: Feed, overrides: Partial<Article> = {}): Promise<Article> {
        const repo = ds.getRepository(Article)
        return repo.save(repo.create({
            userId: feed.userId,
            feedId: feed.id,
            guid: `https://example.com/post/${Math.random()}`,
            title: '文章标题',
            content: '<p>正文</p>',
            contentSnippet: '正文摘要',
            summary: '摘要',
            pubDate: new Date('2026-08-15T10:30:00.000Z'),
            author: '作者',
            categories: ['技术'],
            ...overrides,
        }))
    }

    it('正常触发 webhook：过滤文章、显式字段序列化、响应脱敏写入日志', async () => {
        const feed = await createFeed()
        const hook = await createHook(feed, {
            type: 'webhook',
            config: {
                url: `${baseUrl}/webhook`,
                method: 'POST',
                headers: { 'X-Custom': 'yes', Authorization: 'Bearer request-secret' },
            },
            filter: { title: '^匹配的文章$' },
        })
        const matched = await createArticle(feed, { title: '匹配的文章', link: 'https://example.com/a' })
        const excluded = await createArticle(feed, { title: '另一篇不匹配' })

        await engine.triggerHooks(feed, [matched, excluded])
        await queues.waitForIdle()

        expect(requests).toHaveLength(1)
        const request = requests[0]!
        expect(request.method).toBe('POST')
        expect(request.url).toBe('/webhook')
        expect(request.headers['x-custom']).toBe('yes')
        expect(request.headers.authorization).toBe('Bearer request-secret')
        const payload = request.body as Record<string, unknown>[]
        expect(payload).toHaveLength(1)
        expect(payload[0]).toMatchObject({
            id: matched.id,
            title: '匹配的文章',
            link: 'https://example.com/a',
            pubDate: '2026-08-15T10:30:00.000Z',
            categories: ['技术'],
        })
        expect(payload[0]).not.toHaveProperty('userId')
        expect(payload[0]).not.toHaveProperty('feedId')
        expect(payload[0]).not.toHaveProperty('isRead')

        const logs = await ds.getRepository(HookLog).find({ where: { feedId: feed.id }, relations: { articles: true } })
        expect(logs).toHaveLength(1)
        const log = logs[0]!
        expect(log.type).toBe('webhook')
        expect(log.status).toBe('success')
        expect(log.statusCode).toBe(200)
        expect(log.statusText).toBe('OK')
        expect(log.hookId).toBe(hook.id)
        expect(log.articles?.map((item) => item.id)).toEqual([matched.id])
        const data = log.data as { ok: boolean, token: string, echo: unknown }
        expect(data.ok).toBe(true)
        expect(data.token).toBe(REDACTED_VALUE)
        expect(JSON.stringify(log.headers)).not.toContain('server-secret')
        // 请求中的 Authorization 不进入日志
        expect(JSON.stringify(log)).not.toContain('Bearer request-secret')
    })

    it('过滤后无文章不触发 Hook、不写日志', async () => {
        const feed = await createFeed()
        await createHook(feed, {
            type: 'webhook',
            config: { url: `${baseUrl}/webhook`, method: 'POST' },
            filter: { title: '不存在' },
        })
        const article = await createArticle(feed, { title: '普通文章' })
        await engine.triggerHooks(feed, [article])
        await queues.waitForIdle()
        expect(requests).toHaveLength(0)
        expect(await ds.getRepository(HookLog).count()).toBe(0)
    })

    it('webhook 非 2xx 记录失败日志与状态码/脱敏响应', async () => {
        const feed = await createFeed()
        const hook = await createHook(feed, {
            type: 'webhook',
            config: { url: `${baseUrl}/webhook-fail`, method: 'POST' },
        })
        const article = await createArticle(feed)
        await engine.triggerHooks(feed, [article])
        await queues.waitForIdle()

        const log = await ds.getRepository(HookLog).findOneByOrFail({ hookId: hook.id })
        expect(log.status).toBe('fail')
        expect(log.statusCode).toBe(502)
        expect(log.statusText).toBe('Bad Gateway')
        const data = log.data as { response?: { error: string, token: string } }
        expect(data.response?.error).toBe('bad')
        expect(data.response?.token).toBe(REDACTED_VALUE)
        expect(JSON.stringify(log)).not.toContain('upstream-secret')
    })

    it('webhook 被 SSRF 策略拒绝时只写入脱敏失败日志', async () => {
        const feed = await createFeed()
        const hook = await createHook(feed, {
            type: 'webhook',
            config: { url: 'http://169.254.169.254/latest/meta-data/', method: 'GET' },
        })
        const article = await createArticle(feed)
        await engine.triggerHooks(feed, [article])
        await queues.waitForIdle()
        const log = await ds.getRepository(HookLog).findOneByOrFail({ hookId: hook.id })
        expect(log.status).toBe('fail')
        expect(log.statusCode).toBe(500)
        expect(log.data).toMatchObject({ message: '目标地址被安全策略拒绝', statusCode: 500 })
        expect(JSON.stringify(log)).not.toContain('169.254.169.254')
    })

    it('反转触发仅派发匹配的 isReversed notification/webhook，生产环境不发送 stack/cause', async () => {
        process.env.NODE_ENV = 'production'
        const feed = await createFeed()
        const normalHook = await createHook(feed, {
            type: 'webhook',
            config: { url: `${baseUrl}/webhook`, method: 'POST' },
        })
        const reversedWebhook = await createHook(feed, {
            type: 'webhook',
            config: { url: `${baseUrl}/webhook`, method: 'POST' },
            isReversed: true,
        })
        const reversedNotification = await createHook(feed, {
            type: 'notification',
            isReversed: true,
            config: {
                type: 'Telegram',
                config: { BOT_TOKEN: 'token' },
                option: {},
                isRemotePush: true,
                remotePushUrl: `${baseUrl}/remote`,
            },
        })
        await createHook(feed, {
            type: 'aiSummary',
            isReversed: true,
            config: { type: 'openAI', apiKey: 'secret' },
        })

        const error = new Error('抓取失败')
        error.stack = 'Error: 抓取失败\n    at secret-file.ts:1:1'
        error.cause = new Error('底层原因')
        await engine.reverseTriggerHooks(feed, error)
        await queues.waitForIdle()

        // 反转派发：webhook + remote notification 各 1 次；普通 Hook 未触发
        expect(requests).toHaveLength(2)
        const webhookRequest = requests.find((item) => item.url === '/webhook')
        expect(webhookRequest).toBeDefined()
        const payload = webhookRequest!.body as Record<string, unknown>
        expect(payload.feed).toEqual(serializeFeedSummary(feed))
        expect(payload.message).toBe('抓取失败')
        expect(payload).toHaveProperty('date')
        expect(payload).not.toHaveProperty('stack')
        expect(payload).not.toHaveProperty('cause')

        const remoteRequest = requests.find((item) => item.url === '/forward')
        expect(remoteRequest).toBeDefined()
        const remoteBody = remoteRequest!.body as { desp: string, title: string }
        expect(remoteBody.title).toContain('检测到【 测试订阅源 】发生错误')
        expect(remoteBody.desp).toContain('URL：https://example.com/feed.xml')
        expect(remoteBody.desp).toContain('错误信息：抓取失败')
        expect(remoteBody.desp).not.toContain('错误堆栈')
        expect(remoteBody.desp).not.toContain('secret-file.ts')

        const logs = await ds.getRepository(HookLog).find({ where: { feedId: feed.id } })
        expect(logs).toHaveLength(2)
        expect(logs.map((log) => log.type).sort()).toEqual(['notification', 'webhook'])
        expect(logs.every((log) => log.status === 'success')).toBe(true)
        expect(logs.find((log) => log.hookId === normalHook.id)).toBeUndefined()
        expect(logs.map((log) => log.hookId)).toEqual(expect.arrayContaining([reversedWebhook.id, reversedNotification.id]))
        const notificationLog = logs.find((log) => log.type === 'notification')
        expect(notificationLog?.statusCode).toBe(200)
        expect(notificationLog?.statusText).toBe('OK')
        expect(notificationLog).toBeDefined()
        expect(notificationLog!.headers?.['content-type']).toContain('application/json')
    })

    it('通知正常触发：远程推送分段日志记录状态码/响应头，响应中密钥脱敏', async () => {
        const feed = await createFeed()
        const hook = await createHook(feed, {
            type: 'notification',
            config: {
                type: 'Telegram',
                config: { BOT_TOKEN: 'token-should-redact' },
                option: {},
                isRemotePush: true,
                remotePushUrl: `${baseUrl}/remote`,
                isMergePush: false,
                maxLength: 4096,
            },
        })
        const article = await createArticle(feed, { title: '通知文章', content: '<p>通知正文</p>' })
        await engine.triggerHooks(feed, [article])
        await queues.waitForIdle()

        const forwardRequests = requests.filter((item) => item.url === '/forward')
        expect(forwardRequests).toHaveLength(1)
        const body = forwardRequests[0]!.body as { title: string, desp: string }
        expect(body.title).toContain('通知文章')
        expect(body.desp).toContain('通知正文')

        const log = await ds.getRepository(HookLog).findOne({
            where: { hookId: hook.id },
            relations: { articles: true },
        })
        expect(log?.type).toBe('notification')
        expect(log?.status).toBe('success')
        expect(log?.statusCode).toBe(200)
        expect(log?.statusText).toBe('OK')
        expect(log!.headers?.['content-type']).toContain('application/json')
        expect(log?.articles?.map((item) => item.id)).toEqual([article.id])
        expect(JSON.stringify(log?.data)).not.toContain('token-should-redact')
    })

    it('通知远程推送失败：日志记录失败状态与脱敏错误摘要', async () => {
        const feed = await createFeed()
        const hook = await createHook(feed, {
            type: 'notification',
            config: {
                type: 'Telegram',
                config: { BOT_TOKEN: 'token-should-redact' },
                option: {},
                isRemotePush: true,
                remotePushUrl: `${baseUrl}/forward?fail=1`,
            },
        })
        const article = await createArticle(feed)
        await engine.triggerHooks(feed, [article])
        await queues.waitForIdle()

        const log = await ds.getRepository(HookLog).findOneByOrFail({ hookId: hook.id })
        expect(log.status).toBe('fail')
        expect(log.statusCode).toBe(503)
        expect(log.statusText).toBe('Service Unavailable')
        expect(JSON.stringify(log)).not.toContain('remote-secret')
        expect(JSON.stringify(log)).not.toContain('token-should-redact')
    })

    it('Hook 关联跨用户代理配置时忽略该代理', async () => {
        const feed = await createFeed('user-1')
        const proxyRepo = ds.getRepository(ProxyConfig)
        const foreignProxy = await proxyRepo.save(proxyRepo.create({
            userId: 'user-2',
            name: '他人代理',
            url: 'http://127.0.0.1:1',
        }))
        const hook = await createHook(feed, {
            type: 'webhook',
            config: { url: `${baseUrl}/webhook`, method: 'POST' },
            proxyConfigId: foreignProxy.id,
        })
        const article = await createArticle(feed)
        await engine.triggerHooks(feed, [article])
        await queues.waitForIdle()

        expect(requests).toHaveLength(1)
        const log = await ds.getRepository(HookLog).findOneByOrFail({ hookId: hook.id })
        expect(log.status).toBe('success')
    })

    it('非生产环境反转触发附带 stack/cause', async () => {
        process.env.NODE_ENV = 'test'
        const feed = await createFeed()
        await createHook(feed, {
            type: 'webhook',
            config: { url: `${baseUrl}/webhook`, method: 'POST' },
            isReversed: true,
        })
        const error = new Error('boom')
        error.stack = 'Error: boom\n at line'
        error.cause = new Error('cause-error')
        await engine.reverseTriggerHooks(feed, error)
        await queues.waitForIdle()
        const payload = requests[0]!.body as Record<string, unknown>
        expect(payload.stack).toContain('Error: boom')
        expect(payload.cause).toMatchObject({ name: 'Error', message: 'cause-error' })
    })

    it('反转触发射程超过最近 1 小时日志上限时跳过', async () => {
        process.env.REVERSE_TRIGGER_LIMIT = '2'
        const feed = await createFeed()
        await createHook(feed, {
            type: 'webhook',
            config: { url: `${baseUrl}/webhook`, method: 'POST' },
            isReversed: true,
        })
        const logService = new HookLogService(ds)
        await logService.startLog({ userId: feed.userId, feedId: feed.id, type: 'webhook' })
        await logService.startLog({ userId: feed.userId, feedId: feed.id, type: 'webhook' })
        await engine.reverseTriggerHooks(feed, new Error('too many'))
        await queues.waitForIdle()
        expect(requests).toHaveLength(0)
        expect(await ds.getRepository(HookLog).count({ where: { feedId: feed.id } })).toBe(2)
    })

    it('跨用户脏关联 Hook 不触发（正常与反转均不执行）', async () => {
        const feed = await createFeed('user-1')
        const hookRepo = ds.getRepository(Hook)
        const otherHook = await hookRepo.save(hookRepo.create({
            userId: 'user-2',
            name: '他人 Hook',
            type: 'webhook',
            config: { url: `${baseUrl}/webhook`, method: 'POST' },
            isReversed: false,
        }))
        otherHook.feeds = [feed]
        await hookRepo.save(otherHook)
        const article = await createArticle(feed)
        await engine.triggerHooks(feed, [article])
        await queues.waitForIdle()
        expect(requests).toHaveLength(0)
        expect(await ds.getRepository(HookLog).count()).toBe(0)

        otherHook.isReversed = true
        await hookRepo.save(otherHook)
        await engine.reverseTriggerHooks(feed, new Error('boom'))
        await queues.waitForIdle()
        expect(requests).toHaveLength(0)
        expect(await ds.getRepository(HookLog).count()).toBe(0)
    })

    it('正常触发排除 isReversed Hook；未启用类型不写 HookLog', async () => {
        const feed = await createFeed()
        await createHook(feed, {
            type: 'webhook',
            config: { url: `${baseUrl}/webhook`, method: 'POST' },
            isReversed: true,
        })
        const regularHook = await createHook(feed, {
            type: 'regular',
            config: { contentRegular: 'a', contentReplace: 'b' },
        })
        const article = await createArticle(feed)
        await engine.triggerHooks(feed, [article])
        await queues.waitForIdle()
        expect(requests).toHaveLength(0)
        expect(await ds.getRepository(HookLog).count()).toBe(0)
        expect(regularHook.id).toBeTruthy()
    })

    it('regular 执行器：替换文章正文与摘要，不写 HookLog', async () => {
        const feed = await createFeed()
        const hook = await createHook(feed, {
            type: 'regular',
            config: { contentRegular: '正文', contentReplace: '已替换' },
        })
        const article = await createArticle(feed, { content: '<p>正文内容</p>', contentSnippet: '正文摘要' })
        await engine.triggerHooks(feed, [article])
        await queues.waitForIdle()
        const saved = await ds.getRepository(Article).findOneByOrFail({ id: article.id })
        expect(saved.content).toBe('<p>已替换内容</p>')
        expect(saved.contentSnippet).toBe('已替换摘要')
        expect(await ds.getRepository(HookLog).count({ where: { hookId: hook.id } })).toBe(0)
    })

    it('aiSummary 执行器：调用 OpenAI 兼容端点并写回 aiSummary，不写 HookLog', async () => {
        const feed = await createFeed()
        const hook = await createHook(feed, {
            type: 'aiSummary',
            config: {
                type: 'openAI',
                action: 'summary',
                apiKey: 'sk-engine-secret',
                endpoint: `${baseUrl}/v1`,
                minContentLength: 0,
                maxContextLength: 2048,
                maxTokens: 256,
                responseFormat: 'text',
            },
        })
        const article = await createArticle(feed)
        await engine.triggerHooks(feed, [article])
        await queues.waitForIdle()
        const saved = await ds.getRepository(Article).findOneByOrFail({ id: article.id })
        expect(saved.aiSummary).toBe('AI 摘要结果')
        const aiRequest = requests.find((item) => item.url === '/v1/chat/completions')
        expect(aiRequest).toBeDefined()
        expect(aiRequest!.headers.authorization).toBe('Bearer sk-engine-secret')
        expect(await ds.getRepository(HookLog).count({ where: { hookId: hook.id } })).toBe(0)
    })

    it('通知 Hook 等待 AI 总结超时后继续推送（maxRetries=0）', async () => {
        const feed = await createFeed()
        await createHook(feed, {
            type: 'notification',
            config: {
                type: 'Telegram',
                config: { BOT_TOKEN: 'token' },
                option: {},
                isRemotePush: true,
                remotePushUrl: `${baseUrl}/remote`,
                useAiSummary: true,
                maxRetries: 0,
            },
        })
        const article = await createArticle(feed)
        const slowEngine = new HookEngineService({
            dataSource: ds,
            queues,
            aiSummaryWaitOptions: { maxRetries: 0, initialInterval: 1, maxInterval: 1 },
        })
        await slowEngine.triggerHooks(feed, [article])
        await queues.waitForIdle()
        const forward = requests.find((item) => item.url === '/forward')
        expect(forward).toBeDefined()
        const body = forward!.body as { desp: string }
        expect(body.desp).toContain('文章标题')
        expect(body.desp).toContain('正文')
        const logs = await ds.getRepository(HookLog).find({ where: { feedId: feed.id } })
        expect(logs).toHaveLength(1)
        expect(logs[0]!.status).toBe('success')
    })

    it('序列化工具：文章与 Feed 摘要不包含内部字段', async () => {
        const feed = await createFeed()
        const article = await createArticle(feed, { pubDate: null, aiSummary: 'AI 摘要' })
        const serializedArticle = serializeArticleForHook(article)
        expect(serializedArticle.pubDate).toBeNull()
        expect(serializedArticle.aiSummary).toBe('AI 摘要')
        expect(serializedArticle.fullTextStatus).toBe('skipped')
        expect(serializedArticle.fullTextSource).toBeNull()
        expect(serializedArticle.fullTextScore).toBeNull()
        expect(serializedArticle).not.toHaveProperty('userId')
        const summary = serializeFeedSummary(feed)
        expect(Object.keys(summary).sort()).toEqual(['description', 'id', 'imageUrl', 'title', 'url'])
        expect(summary).not.toHaveProperty('userId')
    })
})
