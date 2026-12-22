import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import path from 'node:path'
import Database from 'better-sqlite3'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { setup, $fetch, url } from '@nuxt/test-utils/e2e'

interface Envelope<T = unknown> {
    code: number
    message: string
    data: T
}

const DB_DIR = 'test/.tmp'
const DB_PATH = `${DB_DIR}/custom-query-api-e2e.db`
const RESOURCE_DIR = path.resolve(`${DB_DIR}/resources-e2e`)
if (existsSync(DB_PATH)) {
    rmSync(DB_PATH)
}
if (existsSync(RESOURCE_DIR)) {
    rmSync(RESOURCE_DIR, { recursive: true, force: true })
}
mkdirSync(DB_DIR, { recursive: true })
mkdirSync(RESOURCE_DIR, { recursive: true })

let rssServer: Server
let rssUrl: string
let cookie = ''
let user2Cookie = ''

const feedXml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel><title>查询测试源</title><link>http://127.0.0.1</link><description>查询测试</description>
<item><title>查询文章一</title><link>http://127.0.0.1/p/1</link><guid>http://127.0.0.1/p/1</guid><description>正文一</description><pubDate>Fri, 15 Aug 2026 10:30:00 GMT</pubDate></item>
</channel></rss>`

describe('CustomQuery / Resource API', async () => {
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
            RESOURCE_DOWNLOAD_PATH: RESOURCE_DIR,
            BETTER_AUTH_SECRET: 'custom-query-api-e2e-secret-0123456789',
            BETTER_AUTH_URL: 'http://localhost:3000',
            HEALTH_CHECK_SECRET: 'custom-query-health-secret',
            CACHE_EXPIRE: '300',
        },
    })

    const api = <T = unknown>(requestPath: string, options: Record<string, unknown> = {}, asUser2 = false): Promise<Envelope<T>> =>
        $fetch<Envelope<T>>(requestPath, {
            ...options,
            headers: {
                cookie: asUser2 ? user2Cookie : cookie,
                ...(options.headers as Record<string, string> | undefined),
            },
        })

    beforeAll(async () => {
        rssServer = createServer((_req: IncomingMessage, res: ServerResponse) => {
            res.writeHead(200, { 'content-type': 'application/rss+xml' })
            res.end(feedXml)
        })
        await new Promise<void>((resolve) => rssServer.listen(0, '127.0.0.1', () => resolve()))
        const address = rssServer.address()
        const port = typeof address === 'object' && address ? address.port : 0
        rssUrl = `http://127.0.0.1:${port}/feed.xml`

        await $fetch('/api/health/database', {
            headers: { authorization: 'Bearer custom-query-health-secret' },
        })
        await $fetch('/api/auth/sign-up/email', {
            method: 'POST',
            body: { name: '查询用户1', email: 'cquser1@example.com', password: 'password123' },
        })
        const login1 = await fetch(url('/api/auth/sign-in/email'), {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ email: 'cquser1@example.com', password: 'password123' }),
        })
        cookie = login1.headers.get('set-cookie')?.split(';')[0] ?? ''
        await $fetch('/api/auth/sign-up/email', {
            method: 'POST',
            body: { name: '查询用户2', email: 'cquser2@example.com', password: 'password123' },
        })
        const login2 = await fetch(url('/api/auth/sign-in/email'), {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ email: 'cquser2@example.com', password: 'password123' }),
        })
        user2Cookie = login2.headers.get('set-cookie')?.split(';')[0] ?? ''
    })

    afterAll(() => {
        rssServer?.close()
        try {
            if (existsSync(DB_PATH)) {
                rmSync(DB_PATH)
            }
            if (existsSync(RESOURCE_DIR)) {
                rmSync(RESOURCE_DIR, { recursive: true, force: true })
            }
        } catch {
            // ignore
        }
    })

    it('CustomQuery 未认证 401、创建校验与 CRUD/公开输出/缓存失效/跨用户隔离', async () => {
        await expect($fetch('/api/custom-queries')).rejects.toMatchObject({ statusCode: 401 })

        const feed = await api<{ id: string }>('/api/feeds', { method: 'POST', body: { url: rssUrl, title: '查询源' } })
        const created = await api<{ id: string, key: string, url: string, format: string }>('/api/custom-queries', {
            method: 'POST',
            body: {
                name: '我的 JSON 查询',
                scope: 'feed',
                format: 'json',
                feedIds: [feed.data.id],
                filter: {},
                filterout: {},
            },
        })
        expect(created.code).toBe(200)
        expect(created.data.key).toMatch(/^custom-query-key:/)
        expect(created.data.url).toContain(`/api/custom-query/rss/${created.data.id}?key=`)

        // scope 校验与关联越权
        await expect(api('/api/custom-queries', {
            method: 'POST',
            body: { name: '缺订阅', scope: 'feed', format: 'rss2.0', feedIds: [] },
        })).rejects.toMatchObject({ statusCode: 400 })
        await expect(api('/api/custom-queries', {
            method: 'POST',
            body: { name: '越权订阅', scope: 'feed', format: 'rss2.0', feedIds: ['other-feed'] },
        })).rejects.toMatchObject({ statusCode: 400 })

        const requestId = created.data.id
        const key = created.data.key
        const publicPath = `/api/custom-query/rss/${requestId}?key=${encodeURIComponent(key)}`
        const publicResponse = await fetch(url(publicPath))
        expect(publicResponse.status).toBe(200)
        expect(publicResponse.headers.get('content-type')).toBe('application/feed+json; charset=UTF-8')
        const bodyText = await publicResponse.text()
        const parsed = JSON.parse(bodyText) as { items: { title: string }[] }
        expect(parsed.items[0]?.title).toBe('查询文章一')

        const missingKey = await fetch(url(`/api/custom-query/rss/${requestId}`))
        expect(missingKey.status).toBe(403)
        const wrongKey = await fetch(url(`/api/custom-query/rss/${requestId}?key=wrong-key`))
        expect(wrongKey.status).toBe(403)
        expect(await wrongKey.text()).not.toContain(key)
        const badId = await fetch(url('/api/custom-query/rss/bad!id?key=x'))
        expect(badId.status).toBe(400)
        const missingQuery = await fetch(url(`/api/custom-query/rss/no-such-query?key=x`))
        expect(missingQuery.status).toBe(404)

        // 缓存命中后更新失效（切换为 Atom）
        await new Promise((resolve) => setTimeout(resolve, 10))
        await api(`/api/custom-queries/${requestId}`, { method: 'PUT', body: { format: 'atom', name: '已更新查询' } })
        const atomResponse = await fetch(url(publicPath))
        expect(atomResponse.status).toBe(200)
        expect(atomResponse.headers.get('content-type')).toBe('application/xml; charset=UTF-8')
        expect(await atomResponse.text()).toContain('<title>已更新查询</title>')

        // 跨用户隔离
        await expect(api(`/api/custom-queries/${requestId}`, {}, true)).rejects.toMatchObject({ statusCode: 404 })
        await expect(api(`/api/custom-queries/${requestId}`, { method: 'PUT', body: { name: 'hijack' } }, true)).rejects.toMatchObject({ statusCode: 404 })
        await expect(api(`/api/custom-queries/${requestId}`, { method: 'DELETE' }, true)).rejects.toMatchObject({ statusCode: 404 })
        expect((await api<{ total: number }>('/api/custom-queries')).data.total).toBe(1)
        expect((await api<{ total: number }>('/api/custom-queries', {}, true)).data.total).toBe(0)

        await api(`/api/custom-queries/${requestId}`, { method: 'DELETE' })
        const afterDelete = await fetch(url(publicPath))
        expect(afterDelete.status).toBe(404)
    })

    it('Resources 未认证 401、列表详情脱敏/跨用户隔离/删除引用保护', async () => {
        await expect($fetch('/api/resources')).rejects.toMatchObject({ statusCode: 401 })
        const file = path.join(RESOURCE_DIR, 'shared.bin')
        writeFileSync(file, 'resource-content')
        const db = new Database(DB_PATH)
        try {
            const users = db.prepare('SELECT id, email FROM user').all() as { id: string, email: string }[]
            const user1Id = users.find((item) => item.email === 'cquser1@example.com')?.id
            const user2Id = users.find((item) => item.email === 'cquser2@example.com')?.id
            expect(user1Id).toBeTruthy()
            expect(user2Id).toBeTruthy()
            const insert = db.prepare(`INSERT INTO resource (id, created_at, updated_at, user_id, url, name, path, type, size, hash, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
            const now = new Date().toISOString()
            insert.run('res-1', now, now, user1Id, 'https://example.com/shared', 'shared.bin', file, 'application/octet-stream', 16, 'hash-a', 'success')
            insert.run('res-2', now, now, user2Id, 'https://example.com/shared', 'shared.bin', file, 'application/octet-stream', 16, 'hash-b', 'success')
        } finally {
            db.close()
        }

        const list = await api<{ total: number, items: Record<string, unknown>[] }>('/api/resources?page=1&limit=10')
        expect(list.data.total).toBe(1)
        expect(list.data.items[0]).not.toHaveProperty('path')
        expect(list.data.items[0]).toMatchObject({ id: 'res-1', sizeFormat: '16 B', status: 'success' })
        const detail = await api<Record<string, unknown>>('/api/resources/res-1')
        expect(detail.data).not.toHaveProperty('path')
        await expect(api('/api/resources/res-2')).rejects.toMatchObject({ statusCode: 404 })

        // 删除第一条仍存在跨用户共享引用 -> 文件不删
        const deletedFirst = await api<{ id: string, fileRemoved: boolean }>('/api/resources/res-1', { method: 'DELETE' })
        expect(deletedFirst.data).toEqual({ id: 'res-1', fileRemoved: false })
        expect(readFileSync(file, 'utf8')).toBe('resource-content')
        await expect(api('/api/resources/res-1')).rejects.toMatchObject({ statusCode: 404 })
        const deletedSecond = await api<{ id: string, fileRemoved: boolean }>('/api/resources/res-2', { method: 'DELETE' }, true)
        expect(deletedSecond.data).toEqual({ id: 'res-2', fileRemoved: true })
        expect(existsSync(file)).toBe(false)
    })
})
