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
            HEALTH_CHECK_SECRET: 'guard-health-check-secret',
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
})
