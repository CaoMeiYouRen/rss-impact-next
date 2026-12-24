import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { DataSource } from 'typeorm'
import { executeAiSummaryHook } from './ai-summary.executor'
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
import type { AISummaryHookConfig } from '@/lib/hooks/types'

const ENTITIES = [Category, Feed, Article, ProxyConfig, Hook, HookLog, CustomQuery, Resource, DailyCount]

interface RecordedRequest {
    url: string
    headers: IncomingMessage['headers']
    body: { model: string, messages: { role: string, content: string }[], response_format?: { type: string }, max_tokens?: number, temperature?: number }
}

let server: Server
let baseUrl: string
let requests: RecordedRequest[] = []
let handler: (req: RecordedRequest, res: ServerResponse) => void = (_req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ choices: [{ message: { content: '默认摘要' } }] }))
}

function readBody(req: IncomingMessage): Promise<string> {
    return new Promise((resolve, reject) => {
        const chunks: Buffer[] = []
        req.on('data', (chunk: Buffer) => chunks.push(Buffer.from(chunk)))
        req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
        req.on('error', reject)
    })
}

function sendCompletion(res: ServerResponse, content: string): void {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ choices: [{ message: { content } }] }))
}

const ENV_KEYS = ['SSRF_ALLOW_PRIVATE_NETWORK', 'SSRF_GUARD_ENABLED'] as const
let savedEnv: Record<string, string | undefined> = {}

beforeAll(async () => {
    server = createServer((req, res) => {
        void (async () => {
            const raw = await readBody(req)
            let body: RecordedRequest['body'] = { model: '', messages: [] }
            try {
                body = JSON.parse(raw) as RecordedRequest['body']
            } catch {
                // ignore
            }
            const recorded: RecordedRequest = { url: req.url ?? '', headers: req.headers, body }
            requests.push(recorded)
            handler(recorded, res)
        })()
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()))
    const address = server.address()
    const port = typeof address === 'object' && address ? address.port : 0
    baseUrl = `http://127.0.0.1:${port}`
})

afterAll(async () => {
    server.closeAllConnections?.()
    await new Promise<void>((resolve) => server.close(() => resolve()))
})

describe('aiSummary Hook 执行器', () => {
    let ds: DataSource
    let feed: Feed

    beforeEach(async () => {
        savedEnv = {}
        for (const key of ENV_KEYS) {
            savedEnv[key] = process.env[key]
        }
        process.env.SSRF_ALLOW_PRIVATE_NETWORK = 'true'
        requests = []
        handler = (_req, res) => {
            sendCompletion(res, '默认摘要')
        }
        ds = new DataSource({
            type: 'better-sqlite3',
            database: ':memory:',
            namingStrategy: new SnakeCaseNamingStrategy(),
            synchronize: true,
            entities: ENTITIES,
        })
        await ds.initialize()
        const feedRepo = ds.getRepository(Feed)
        feed = await feedRepo.save(feedRepo.create({
            userId: 'user-1',
            url: 'https://example.com/feed.xml',
            title: 'AI 测试源',
        }))
    })

    afterEach(async () => {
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

    async function createArticle(overrides: Partial<Article> = {}): Promise<Article> {
        const repo = ds.getRepository(Article)
        return repo.save(repo.create({
            userId: 'user-1',
            feedId: feed.id,
            guid: `https://example.com/post/${Math.random()}`,
            title: '测试文章',
            content: '<p>这是一段足够长的正文内容，用于测试 AI 总结功能。</p>',
            contentSnippet: '这是一段足够长的正文内容，用于测试 AI 总结功能。',
            ...overrides,
        }))
    }

    function baseConfig(overrides: Partial<AISummaryHookConfig> = {}): AISummaryHookConfig {
        return {
            type: 'openAI',
            action: 'summary',
            apiKey: 'sk-test-key',
            endpoint: `${baseUrl}/v1`,
            model: 'test-model',
            timeout: 10,
            temperature: 0.2,
            maxContextLength: 4096,
            maxTokens: 512,
            responseFormat: 'text',
            minContentLength: 0,
            isOnlySummaryEmpty: false,
            isSplit: true,
            isIncludeTitle: true,
            contentType: 'text',
            ...overrides,
        }
    }

    it('摘要成功：调用 chat/completions、写入 aiSummary、请求头带 API Key', async () => {
        const repo = ds.getRepository(Article)
        const article = await createArticle()
        const result = await executeAiSummaryHook({
            config: baseConfig(),
            articles: [article],
            articleRepository: repo,
        })
        expect(result).toEqual({ processed: 1, updated: 1, failed: 0 })
        expect(requests).toHaveLength(1)
        expect(requests[0]!.url).toBe('/v1/chat/completions')
        expect(requests[0]!.headers.authorization).toBe('Bearer sk-test-key')
        expect(requests[0]!.body.model).toBe('test-model')
        expect(requests[0]!.body.response_format).toEqual({ type: 'text' })
        expect(requests[0]!.body.temperature).toBe(0.2)
        expect(requests[0]!.body.max_tokens).toBe(512)
        const saved = await repo.findOneByOrFail({ id: article.id })
        expect(saved.aiSummary).toBe('默认摘要')
    })

    it('isOnlySummaryEmpty 跳过已有摘要，短正文按 minContentLength 跳过', async () => {
        const repo = ds.getRepository(Article)
        const existing = await createArticle({ summary: '已有摘要' })
        const short = await createArticle({ title: '短', content: '短', contentSnippet: '短' })
        const result = await executeAiSummaryHook({
            config: baseConfig({ isOnlySummaryEmpty: true, minContentLength: 10 }),
            articles: [existing, short],
            articleRepository: repo,
        })
        expect(result.processed).toBe(0)
        expect(requests).toHaveLength(0)
    })

    it('上游失败或空响应不覆盖已有 aiSummary', async () => {
        const repo = ds.getRepository(Article)
        const article = await createArticle({ aiSummary: '旧摘要' })
        handler = (_req, res) => {
            res.writeHead(500, { 'content-type': 'application/json' })
            res.end(JSON.stringify({ error: 'upstream failed', token: 'secret' }))
        }
        let result = await executeAiSummaryHook({
            config: baseConfig(),
            articles: [article],
            articleRepository: repo,
        })
        expect(result.updated).toBe(0)
        expect(result.failed).toBe(1)
        expect((await repo.findOneByOrFail({ id: article.id })).aiSummary).toBe('旧摘要')

        handler = (_req, res) => sendCompletion(res, '   ')
        result = await executeAiSummaryHook({
            config: baseConfig(),
            articles: [article],
            articleRepository: repo,
        })
        expect(result.updated).toBe(0)
        expect((await repo.findOneByOrFail({ id: article.id })).aiSummary).toBe('旧摘要')
    })

    it('generateCategory：解析 tags 合并去重写回 categories，json_object 默认格式', async () => {
        const repo = ds.getRepository(Article)
        const article = await createArticle({ categories: ['已有分类', '技术'] })
        handler = (_req, res) => sendCompletion(res, JSON.stringify({ tags: ['技术', 'AI', 'AI', ' 新标签 '] }))
        const result = await executeAiSummaryHook({
            config: baseConfig({
                action: 'generateCategory',
                responseFormat: undefined,
                prompt: '自定义分类提示',
            }),
            articles: [article],
            articleRepository: repo,
        })
        expect(result.updated).toBe(1)
        expect(requests[0]!.body.response_format).toEqual({ type: 'json_object' })
        expect(requests[0]!.body.messages[0]!.content).toBe('自定义分类提示')
        expect(requests[0]!.body.messages[1]!.content).toContain('categories: 已有分类, 技术')
        const saved = await repo.findOneByOrFail({ id: article.id })
        expect(saved.categories).toEqual(['已有分类', '技术', 'AI', '新标签'])
    })

    it('generateCategory 解析失败或返回 error 时不写坏数据', async () => {
        const repo = ds.getRepository(Article)
        const article = await createArticle({ categories: ['旧分类'] })
        handler = (_req, res) => sendCompletion(res, 'not-json')
        let result = await executeAiSummaryHook({
            config: baseConfig({ action: 'generateCategory', responseFormat: 'json_object' }),
            articles: [article],
            articleRepository: repo,
        })
        expect(result.updated).toBe(0)
        expect((await repo.findOneByOrFail({ id: article.id })).categories).toEqual(['旧分类'])

        handler = (_req, res) => sendCompletion(res, JSON.stringify({ error: '无法生成标签' }))
        result = await executeAiSummaryHook({
            config: baseConfig({ action: 'generateCategory', responseFormat: 'json_object' }),
            articles: [article],
            articleRepository: repo,
        })
        expect(result.updated).toBe(0)
    })

    it('按 token 分段调用；任一分段失败则不写入摘要', async () => {
        const repo = ds.getRepository(Article)
        const longContent = 'a'.repeat(400)
        const article = await createArticle({ content: longContent, contentSnippet: longContent })
        let call = 0
        handler = (_req, res) => {
            call++
            if (call === 2) {
                res.writeHead(500, { 'content-type': 'application/json' })
                res.end('{}')
                return
            }
            sendCompletion(res, `part-${call}`)
        }
        const result = await executeAiSummaryHook({
            config: baseConfig({
                maxContextLength: 30,
                prompt: 'sys',
                isSplit: true,
            }),
            articles: [article],
            articleRepository: repo,
        })
        expect(requests.length).toBeGreaterThan(1)
        expect(result.updated).toBe(0)
        expect((await repo.findOneByOrFail({ id: article.id })).aiSummary).toBeNull()
    })

    it('分类分段中任一分段失败时不写回部分标签', async () => {
        const repo = ds.getRepository(Article)
        const longContent = 'b'.repeat(400)
        const article = await createArticle({
            content: longContent,
            contentSnippet: longContent,
            categories: ['旧分类'],
        })
        let call = 0
        handler = (_req, res) => {
            call++
            if (call === 2) {
                res.writeHead(500, { 'content-type': 'application/json' })
                res.end('{}')
                return
            }
            sendCompletion(res, JSON.stringify({ tags: [`部分标签-${call}`] }))
        }
        const result = await executeAiSummaryHook({
            config: baseConfig({
                action: 'generateCategory',
                responseFormat: 'json_object',
                maxContextLength: 30,
                prompt: 'sys',
                isSplit: true,
            }),
            articles: [article],
            articleRepository: repo,
        })
        expect(requests.length).toBeGreaterThan(1)
        expect(result.updated).toBe(0)
        expect(result.failed).toBe(1)
        const saved = await repo.findOneByOrFail({ id: article.id })
        expect(saved.categories).toEqual(['旧分类'])
    })

    it('支持调度器与自定义 endpoint / 最大 token 过小跳过', async () => {
        const repo = ds.getRepository(Article)
        const article = await createArticle()
        const schedule = vi.fn(async (task: () => Promise<void>) => {
            await task()
        })
        const result = await executeAiSummaryHook({
            config: baseConfig({ endpoint: `${baseUrl}/custom/chat/completions` }),
            articles: [article],
            articleRepository: repo,
            schedule,
        })
        expect(result.updated).toBe(1)
        expect(schedule).toHaveBeenCalledTimes(1)
        expect(requests[0]!.url).toBe('/custom/chat/completions')

        requests = []
        const tooSmall = await executeAiSummaryHook({
            config: baseConfig({ maxContextLength: 1 }),
            articles: [article],
            articleRepository: repo,
        })
        expect(tooSmall.updated).toBe(0)
        expect(requests).toHaveLength(0)
    })
})
