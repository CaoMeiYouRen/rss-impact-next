import { existsSync, mkdirSync, rmSync } from 'node:fs'
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { setup, $fetch, url } from '@nuxt/test-utils/e2e'

const DB_DIR = 'test/.tmp'
const DB_PATH = `${DB_DIR}/feeds-preview-guard-e2e.db`

if (existsSync(DB_PATH)) {
    rmSync(DB_PATH)
}
mkdirSync(DB_DIR, { recursive: true })

describe('订阅源预览 SSRF 防护（guard 启用）', async () => {
    await setup({
        server: true,
        setupTimeout: 600000,
        teardownTimeout: 120000,
        env: {
            DATABASE_TYPE: 'sqlite',
            DB_PATH,
            DB_MIGRATIONS_RUN: 'true',
            ALLOW_PRIVATE_FEED_URLS: 'false',
            BETTER_AUTH_SECRET: 'rss-impact-next-guard-test-secret-0123456789',
            BETTER_AUTH_URL: 'http://localhost:3000',
            HEALTH_CHECK_SECRET: 'guard-health-check-secret',
            MAX_FEEDS_PER_USER: '1',
        },
    })

    let cookie = ''

    beforeAll(async () => {
        await $fetch('/api/health/database', {
            headers: { authorization: 'Bearer guard-health-check-secret' },
        })
        await $fetch('/api/auth/sign-up/email', {
            method: 'POST',
            body: { name: '防护测试', email: 'guard@example.com', password: 'password123' },
        })
        const login = await fetch(url('/api/auth/sign-in/email'), {
            method: 'POST',
            headers: { 'content-type': 'application/json', origin: url('/') },
            body: JSON.stringify({ email: 'guard@example.com', password: 'password123' }),
        })
        cookie = login.headers.get('set-cookie')?.split(';')[0] ?? ''
        expect(cookie).toBeTruthy()
    })

    afterAll(() => {
        try {
            if (existsSync(DB_PATH)) {
                rmSync(DB_PATH)
            }
        } catch {
            // ignore
        }
    })

    it('默认拒绝环回/内网/元数据地址与非法协议，且不回传内部错误', async () => {
        const blockedUrls = [
            'http://127.0.0.1:9/feed.xml',
            'http://localhost/feed.xml',
            'http://[::1]/feed.xml',
            'http://[::ffff:127.0.0.1]/feed.xml',
            'http://[::ffff:10.0.0.1]/',
            'http://[::ffff:169.254.169.254]/latest/meta-data',
            'http://[::127.0.0.1]/feed.xml',
            'ftp://example.com/feed.xml',
            'file:///etc/passwd',
        ]
        for (const blocked of blockedUrls) {
            const error = await $fetch('/api/feeds/preview', {
                method: 'POST',
                body: { url: blocked },
                headers: { cookie },
            }).catch((caught: unknown) => caught) as { statusCode?: number, data?: { message?: string } }
            expect(error.statusCode, blocked).toBe(400)
            const serialized = JSON.stringify(error)
            expect(serialized, blocked).not.toContain('禁止访问')
            expect(serialized, blocked).not.toContain('ENOTFOUND')
        }
    })

    it('API 错误响应按 Accept-Language 本地化并保持统一 envelope', async () => {
        const defaultError = await $fetch('/api/feeds/import', {
            method: 'POST',
            body: { content: '<opml/>' },
        }).catch((caught: unknown) => caught) as { statusCode?: number, data?: { code?: number, message?: string, timestamp?: string } }
        expect(defaultError.statusCode).toBe(401)
        expect(defaultError.data).toMatchObject({ code: 401, message: '未认证，请先登录' })
        expect(typeof defaultError.data?.timestamp).toBe('string')

        const englishError = await $fetch('/api/feeds/import', {
            method: 'POST',
            headers: { 'accept-language': 'en-US,en;q=0.9' },
            body: { content: '<opml/>' },
        }).catch((caught: unknown) => caught) as { statusCode?: number, data?: { code?: number, message?: string } }
        expect(englishError.statusCode).toBe(401)
        expect(englishError.data?.code).toBe(401)
        expect(englishError.data?.message).toContain('Unauthorized')
    })

    it('直接创建订阅受每用户订阅上限约束（达到 MAX_FEEDS_PER_USER 后拒绝）', async () => {
        const first = await $fetch<{ code: number }>('/api/feeds', {
            method: 'POST',
            headers: { cookie, origin: url('/') },
            body: { url: 'https://example.com/quota-1.xml', title: '配额源1', isEnabled: false },
        })
        expect(first.code).toBe(200)
        const error = await $fetch('/api/feeds', {
            method: 'POST',
            headers: { cookie, origin: url('/') },
            body: { url: 'https://example.com/quota-2.xml', title: '配额源2', isEnabled: false },
        }).catch((caught: unknown) => caught) as { statusCode?: number, data?: { message?: string } }
        expect(error.statusCode).toBe(400)
    })

    it('API 校验/资源错误按 Accept-Language 本地化且不泄露中文细节', async () => {
        const validationError = await $fetch('/api/feeds', {
            method: 'POST',
            headers: { cookie, origin: url('/'), 'accept-language': 'en-US' },
            body: { url: 'not-a-url' },
        }).catch((caught: unknown) => caught) as { statusCode?: number, data?: { code?: number, message?: string, data?: { errors?: { field?: string, message?: string }[] } } }
        expect(validationError.statusCode).toBe(400)
        expect(validationError.data?.message).toBe('Validation failed')
        expect(validationError.data?.data?.errors?.[0]?.message).toBe('Only credential-free http/https URLs are supported')

        const notFoundError = await $fetch('/api/feeds/no-such-id', {
            headers: { cookie, 'accept-language': 'en-US' },
        }).catch((caught: unknown) => caught) as { statusCode?: number, data?: { message?: string } }
        expect(notFoundError.statusCode).toBe(404)
        expect(notFoundError.data?.message).toBe('Feed not found')
    })

    it('伪造不同 X-Forwarded-For 不能绕过认证接口限流', async () => {
        let rateLimited = false
        for (let attempt = 0; attempt < 10; attempt++) {
            const response = await fetch(url('/api/auth/sign-in/email'), {
                method: 'POST',
                headers: {
                    'content-type': 'application/json',
                    origin: url('/'),
                    'x-forwarded-for': `203.0.113.${attempt + 1}`,
                },
                body: JSON.stringify({ email: 'guard@example.com', password: 'wrong-password' }),
            })
            if (response.status === 429) {
                rateLimited = true
                break
            }
        }
        expect(rateLimited).toBe(true)
    })
})
