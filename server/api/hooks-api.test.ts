import { existsSync, mkdirSync, rmSync } from 'node:fs'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { setup, $fetch, url } from '@nuxt/test-utils/e2e'

interface Envelope<T = unknown> {
    code: number
    message: string
    data: T
}

interface HookResponse {
    id: string
    name: string
    config: { headers: Record<string, string> }
    feeds: { id: string }[]
    proxyConfigId: string | null
}

interface HookListResponse {
    total: number
    items: Record<string, unknown>[]
}

interface HookLogListResponse {
    total: number
    items: {
        id: string
        data?: unknown
        headers?: unknown
        hook?: { name: string } | null
        feed?: { id: string } | null
        articles: Record<string, unknown>[]
    }[]
}

interface HookLogDetail {
    status: string
    data: { token: string }
}

const DB_DIR = 'test/.tmp'
const DB_PATH = `${DB_DIR}/hooks-api-e2e.db`
if (existsSync(DB_PATH)) {
    rmSync(DB_PATH)
}
mkdirSync(DB_DIR, { recursive: true })

let rssServer: Server
let hookServer: Server
let rssUrl: string
let hookUrl: string
let hookRequests = 0

function basicRss(guidSuffix: string): string {
    return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel><title>Hook API 测试源</title><link>http://127.0.0.1</link><description>Hook API 测试</description>
<item><title>Hook 测试文章 ${guidSuffix}</title><link>http://127.0.0.1/posts/${guidSuffix}</link><guid>http://127.0.0.1/posts/${guidSuffix}</guid><description>正文 ${guidSuffix}</description></item>
</channel></rss>`
}

describe('Hooks / HookLogs API', async () => {
    await setup({
        server: true,
        setupTimeout: 600000,
        teardownTimeout: 120000,
        env: {
            DATABASE_TYPE: 'sqlite',
            DB_PATH,
            DB_MIGRATIONS_RUN: 'true',
            ALLOW_PRIVATE_FEED_URLS: 'true',
            ALLOW_PRIVATE_FEED_URLS_ALLOW_PRODUCTION: 'true',
            SSRF_ALLOW_PRIVATE_NETWORK: 'true',
            BETTER_AUTH_SECRET: 'hooks-api-e2e-secret-0123456789abcdef',
            BETTER_AUTH_URL: 'http://localhost:3000',
            HEALTH_CHECK_SECRET: 'hooks-health-check-secret',
        },
    })

    let cookie = ''
    let user2Cookie = ''

    const api = <T = unknown>(path: string, options: Record<string, unknown> = {}, asUser2 = false): Promise<Envelope<T>> =>
        $fetch<Envelope<T>>(path, {
            ...options,
            headers: {
                cookie: asUser2 ? user2Cookie : cookie,
                ...(options.headers as Record<string, string> | undefined),
            },
        })

    beforeAll(async () => {
        rssServer = createServer((req: IncomingMessage, res: ServerResponse) => {
            const parsed = new URL(req.url ?? '/', 'http://127.0.0.1')
            const version = parsed.searchParams.get('v') ?? '1'
            res.writeHead(200, { 'content-type': 'application/rss+xml' })
            res.end(basicRss(version))
        })
        await new Promise<void>((resolve) => rssServer.listen(0, '127.0.0.1', () => resolve()))
        const rssAddress = rssServer.address()
        const rssPort = typeof rssAddress === 'object' && rssAddress ? rssAddress.port : 0
        rssUrl = `http://127.0.0.1:${rssPort}/feed.xml`

        hookServer = createServer((req: IncomingMessage, res: ServerResponse) => {
            hookRequests++
            req.resume()
            req.on('end', () => {
                res.writeHead(200, { 'content-type': 'application/json', 'x-hook': 'ok' })
                res.end(JSON.stringify({ received: true, token: 'server-secret' }))
            })
        })
        await new Promise<void>((resolve) => hookServer.listen(0, '127.0.0.1', () => resolve()))
        const hookAddress = hookServer.address()
        const hookPort = typeof hookAddress === 'object' && hookAddress ? hookAddress.port : 0
        hookUrl = `http://127.0.0.1:${hookPort}/webhook`

        await $fetch('/api/health/database', {
            headers: { authorization: 'Bearer hooks-health-check-secret' },
        })
        await $fetch('/api/auth/sign-up/email', {
            method: 'POST',
            body: { name: 'Hook 用户1', email: 'hookuser1@example.com', password: 'password123' },
        })
        const login1 = await fetch(url('/api/auth/sign-in/email'), {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ email: 'hookuser1@example.com', password: 'password123' }),
        })
        cookie = login1.headers.get('set-cookie')?.split(';')[0] ?? ''
        await $fetch('/api/auth/sign-up/email', {
            method: 'POST',
            body: { name: 'Hook 用户2', email: 'hookuser2@example.com', password: 'password123' },
        })
        const login2 = await fetch(url('/api/auth/sign-in/email'), {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ email: 'hookuser2@example.com', password: 'password123' }),
        })
        user2Cookie = login2.headers.get('set-cookie')?.split(';')[0] ?? ''
    })

    afterAll(() => {
        rssServer?.close()
        hookServer?.close()
        try {
            if (existsSync(DB_PATH)) {
                rmSync(DB_PATH)
            }
        } catch {
            // ignore
        }
    })

    it('未认证访问返回 401', async () => {
        for (const path of ['/api/hooks', '/api/hooks/options', '/api/hook-logs']) {
            await expect($fetch(path), path).rejects.toMatchObject({ statusCode: 401 })
        }
    })

    it('options 返回枚举选项', async () => {
        const res = await api<{ hookTypes: string[], pushTypes: { value: string }[], webhookMethods: string[] }>('/api/hooks/options')
        expect(res.code).toBe(200)
        expect(res.data.hookTypes).toContain('notification')
        expect(res.data.pushTypes.some((item) => item.value === 'Telegram')).toBe(true)
        expect(res.data.webhookMethods).toContain('PATCH')
    })

    it('CRUD、密钥掩码/保留、关联归属校验与跨用户隔离', async () => {
        const feed1 = await api<{ id: string }>('/api/feeds', { method: 'POST', body: { url: `${rssUrl}?v=1`, title: 'Hook 源1' } })
        const feed2 = await api<{ id: string }>('/api/feeds', { method: 'POST', body: { url: `${rssUrl}?v=2`, title: 'Hook 源2' } }, true)
        const proxy1 = await api<{ id: string }>('/api/proxy-configs', { method: 'POST', body: { name: 'P1', url: 'http://127.0.0.1:7890' } })
        const proxy2 = await api<{ id: string }>('/api/proxy-configs', { method: 'POST', body: { name: 'P2', url: 'http://127.0.0.1:7891' } }, true)

        const created = await api<HookResponse>('/api/hooks', {
            method: 'POST',
            body: {
                name: 'API Webhook',
                type: 'webhook',
                config: {
                    url: hookUrl,
                    method: 'POST',
                    headers: { Authorization: 'Bearer top-secret', 'X-Custom': 'ok' },
                    timeout: 30,
                },
                filter: {},
                filterout: {},
                proxyConfigId: proxy1.data.id,
                feedIds: [feed1.data.id],
            },
        })
        expect(created.code).toBe(200)
        expect(created.data.config.headers.Authorization).toBe('••••••••')
        expect(created.data.config.headers['X-Custom']).toBe('ok')
        expect(created.data.feeds[0]!.id).toBe(feed1.data.id)

        const id = created.data.id
        const list = await api<HookListResponse>('/api/hooks?page=1&limit=10')
        expect(list.data.total).toBe(1)
        expect(list.data.items[0]).not.toHaveProperty('config')

        // 关联越权拒绝
        await expect(api('/api/hooks', {
            method: 'POST',
            body: {
                name: '越权',
                type: 'webhook',
                config: { url: hookUrl, method: 'POST', timeout: 30 },
                filter: {},
                filterout: {},
                feedIds: [feed2.data.id],
            },
        })).rejects.toMatchObject({ statusCode: 400 })
        await expect(api('/api/hooks', {
            method: 'POST',
            body: {
                name: '越权代理',
                type: 'webhook',
                config: { url: hookUrl, method: 'POST', timeout: 30 },
                filter: {},
                filterout: {},
                proxyConfigId: proxy2.data.id,
            },
        })).rejects.toMatchObject({ statusCode: 400 })

        // 更新：掩码保留 + 新值替换 + 修改其他字段
        const updated = await api<HookResponse>(`/api/hooks/${id}`, {
            method: 'PUT',
            body: {
                name: 'API Webhook 更新',
                proxyConfigId: null,
                config: {
                    url: hookUrl,
                    method: 'POST',
                    headers: { Authorization: '••••••••', 'X-Custom': 'changed' },
                    timeout: 30,
                },
            },
        })
        expect(updated.data.name).toBe('API Webhook 更新')
        expect(updated.data.config.headers.Authorization).toBe('••••••••')
        expect(updated.data.config.headers['X-Custom']).toBe('changed')
        await expect(api(`/api/hooks/${id}`, {
            method: 'PUT',
            body: { type: 'webhook', config: { url: 'not-a-url' } },
        })).rejects.toMatchObject({ statusCode: 400 })

        // 跨用户不可见/不可改/不可删
        await expect(api(`/api/hooks/${id}`, {}, true)).rejects.toMatchObject({ statusCode: 404 })
        await expect(api(`/api/hooks/${id}`, { method: 'PUT', body: { name: 'hijack' } }, true)).rejects.toMatchObject({ statusCode: 404 })
        await expect(api(`/api/hooks/${id}`, { method: 'DELETE' }, true)).rejects.toMatchObject({ statusCode: 404 })

        // 触发一次 Hook 生成日志（更新 feed URL 产生新 guid 后刷新）
        await api(`/api/feeds/${feed1.data.id}`, { method: 'PUT', body: { url: `${rssUrl}?v=3` } })
        await api(`/api/feeds/${feed1.data.id}/refresh`, { method: 'POST' })
        let logs: HookLogListResponse = { total: 0, items: [] }
        for (let index = 0; index < 30; index++) {
            const res = await api<HookLogListResponse>('/api/hook-logs?page=1&limit=10')
            if (res.data.total > 0) {
                logs = res.data
                break
            }
            await new Promise((resolve) => setTimeout(resolve, 100))
        }
        expect(hookRequests).toBeGreaterThan(0)
        expect(logs.total).toBe(1)
        expect(logs.items[0]).not.toHaveProperty('data')
        expect(logs.items[0]).not.toHaveProperty('headers')
        expect(logs.items[0].hook?.name).toBe('API Webhook 更新')
        expect(logs.items[0].feed?.id).toBe(feed1.data.id)
        expect(logs.items[0].articles).toHaveLength(1)

        const logId = logs.items[0]!.id
        const detail = await api<HookLogDetail>(`/api/hook-logs/${logId}`)
        expect(detail.data.status).toBe('success')
        expect(detail.data.data.token).toBe('[REDACTED]')
        await expect(api(`/api/hook-logs/${logId}`, {}, true)).rejects.toMatchObject({ statusCode: 404 })

        const deleted = await api<{ id: string }>(`/api/hooks/${id}`, { method: 'DELETE' })
        expect(deleted.data.id).toBe(id)
        await expect(api(`/api/hooks/${id}`)).rejects.toMatchObject({ statusCode: 404 })
    })
})
