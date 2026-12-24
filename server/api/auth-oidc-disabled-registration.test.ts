import { existsSync, mkdirSync, rmSync } from 'node:fs'
import Database from 'better-sqlite3'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { $fetch, setup, url } from '@nuxt/test-utils/e2e'
import { startMockOidcProvider, type MockOidcProvider } from '../../tests/mocks/oidc-provider'

const DB_DIR = 'test/.tmp'
const DB_PATH = `${DB_DIR}/auth-oidc-disabled-reg-e2e.db`
const AUTH_SECRET = 'rss-impact-next-oidc-disabled-reg-secret-0123456789'


function countUsers(email: string): number {
    const sqlite = new Database(DB_PATH)
    try {
        const row = sqlite.prepare('SELECT COUNT(*) AS count FROM "user" WHERE email = ?').get(email) as { count: number }
        return row.count
    } finally {
        sqlite.close()
    }
}

if (existsSync(DB_PATH)) {
    rmSync(DB_PATH)
}
mkdirSync(DB_DIR, { recursive: true })
const mockProvider: MockOidcProvider = await startMockOidcProvider()

describe('DISABLE_REGISTRATION=true 时禁止 OIDC 新用户注册', async () => {
    await setup({
        server: true,
        setupTimeout: 600000,
        teardownTimeout: 120000,
        env: {
            DATABASE_TYPE: 'sqlite',
            DB_PATH,
            DB_MIGRATIONS_RUN: 'true',
            BETTER_AUTH_SECRET: AUTH_SECRET,
            BETTER_AUTH_URL: 'http://localhost:3000',
            HEALTH_CHECK_SECRET: 'oidc-disabled-reg-health-secret',
            DISABLE_REGISTRATION: 'true',
            AUTH_RATE_LIMIT_MAX: '1000',
            RATE_LIMIT_AUTH_MAX_REQUESTS: '1000',
            RATE_LIMIT_MAX_REQUESTS: '1000',
            OIDC_ISSUER: mockProvider.baseUrl,
            OIDC_CLIENT_ID: 'mock-client-id',
            OIDC_CLIENT_SECRET: 'mock-client-secret',
            OIDC_PROVIDER_ID: 'mock-oidc',
            OIDC_DISPLAY_NAME: 'Mock OIDC',
        },
    })

    beforeAll(async () => {
        await $fetch('/api/health/database', { headers: { authorization: 'Bearer oidc-disabled-reg-health-secret' } })
    })

    afterAll(async () => {
        await mockProvider?.close()
        try {
            if (existsSync(DB_PATH)) {
                rmSync(DB_PATH)
            }
        } catch {
            // ignore
        }
    })

    it('邮箱密码注册与 OIDC 新用户注册均被拒绝且不创建用户', async () => {
        const signUp = await fetch(url('/api/auth/sign-up/email'), {
            method: 'POST',
            headers: { 'content-type': 'application/json', origin: url('/') },
            body: JSON.stringify({ name: 'Disabled', email: 'disabled-email@example.com', password: 'password123' }),
        })
        expect(signUp.ok).toBe(false)
        expect(countUsers('disabled-email@example.com')).toBe(0)

        mockProvider.setProfile({
            sub: 'sub-disabled',
            email: 'disabled-oidc@example.com',
            name: 'Disabled OIDC',
            email_verified: true,
        })
        const start = await fetch(url('/api/auth/sign-in/social'), {
            method: 'POST',
            headers: { 'content-type': 'application/json', origin: url('/') },
            body: JSON.stringify({ provider: 'mock-oidc', callbackURL: '/feeds', disableRedirect: true }),
        })
        expect(start.ok).toBe(true)
        const { url: authorizeUrl } = await start.json() as { url: string }
        const authorizeResponse = await fetch(authorizeUrl, { redirect: 'manual' })
        const providerRedirect = authorizeResponse.headers.get('location') ?? ''
        const callbackUrl = new URL(providerRedirect)
        const stateCookies = start.headers.getSetCookie().map((cookie) => cookie.split(';')[0]).join('; ')
        const callbackResponse = await fetch(url(`${callbackUrl.pathname}${callbackUrl.search}`), {
            headers: { cookie: stateCookies },
            redirect: 'manual',
        })
        expect(callbackResponse.status).toBe(302)
        expect(callbackResponse.headers.get('location') ?? '').toContain('error=signup_disabled')
        expect(callbackResponse.headers.getSetCookie().map((cookie) => cookie.split(';')[0]).join('; ')).not.toContain('session_token')
        expect(countUsers('disabled-oidc@example.com')).toBe(0)
    })
})
