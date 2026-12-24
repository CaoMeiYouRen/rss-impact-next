import { createServer, type Server } from 'node:http'
import { existsSync, mkdirSync, rmSync } from 'node:fs'
import Database from 'better-sqlite3'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { $fetch, setup, url } from '@nuxt/test-utils/e2e'

const DB_DIR = 'test/.tmp'
const DB_PATH = `${DB_DIR}/auth-oidc-e2e.db`
const AUTH_SECRET = 'rss-impact-next-oidc-test-secret-0123456789'
const CLIENT_ID = 'mock-client-id'
const CLIENT_SECRET = 'mock-client-secret-do-not-leak'

interface MockProfile {
    sub: string
    email: string
    name: string
    email_verified: boolean
}

let mockServer: Server
let mockBaseUrl = ''
let currentProfile: MockProfile = {
    sub: 'sub-default',
    email: 'oidc-default@example.com',
    name: 'OIDC Default',
    email_verified: true,
}
const codeProfiles = new Map<string, MockProfile>()
const tokenProfiles = new Map<string, MockProfile>()
let codeCounter = 0

async function startMockOidcProvider(): Promise<void> {
    mockServer = createServer((req, res) => {
        const requestUrl = new URL(req.url ?? '/', mockBaseUrl)
        if (requestUrl.pathname === '/.well-known/openid-configuration') {
            res.writeHead(200, { 'content-type': 'application/json' })
            res.end(JSON.stringify({
                issuer: mockBaseUrl,
                authorization_endpoint: `${mockBaseUrl}/authorize`,
                token_endpoint: `${mockBaseUrl}/token`,
                userinfo_endpoint: `${mockBaseUrl}/userinfo`,
                response_types_supported: ['code'],
                grant_types_supported: ['authorization_code'],
                subject_types_supported: ['public'],
                token_endpoint_auth_methods_supported: ['client_secret_post', 'client_secret_basic'],
                id_token_signing_alg_values_supported: ['RS256'],
            }))
            return
        }
        if (requestUrl.pathname === '/authorize') {
            const redirectUri = requestUrl.searchParams.get('redirect_uri') ?? ''
            const state = requestUrl.searchParams.get('state') ?? ''
            codeCounter += 1
            const code = `mock-code-${codeCounter}`
            codeProfiles.set(code, currentProfile)
            res.writeHead(302, {
                location: `${redirectUri}?code=${encodeURIComponent(code)}&state=${encodeURIComponent(state)}`,
            })
            res.end()
            return
        }
        if (requestUrl.pathname === '/token' && req.method === 'POST') {
            let body = ''
            req.on('data', (chunk: Buffer) => {
                body += chunk.toString()
            })
            req.on('end', () => {
                const params = new URLSearchParams(body)
                const code = params.get('code') ?? ''
                const profile = codeProfiles.get(code) ?? currentProfile
                const accessToken = `mock-access-${code}`
                tokenProfiles.set(accessToken, profile)
                res.writeHead(200, { 'content-type': 'application/json' })
                res.end(JSON.stringify({
                    access_token: accessToken,
                    token_type: 'Bearer',
                    expires_in: 3600,
                    scope: 'openid email profile',
                }))
            })
            return
        }
        if (requestUrl.pathname === '/userinfo') {
            const authorization = req.headers.authorization ?? ''
            const accessToken = authorization.replace(/^Bearer\s+/iu, '')
            const profile = tokenProfiles.get(accessToken)
            if (!profile) {
                res.writeHead(401, { 'content-type': 'application/json' })
                res.end(JSON.stringify({ error: 'invalid_token' }))
                return
            }
            res.writeHead(200, { 'content-type': 'application/json' })
            res.end(JSON.stringify({
                sub: profile.sub,
                email: profile.email,
                email_verified: profile.email_verified,
                name: profile.name,
            }))
            return
        }
        res.writeHead(404, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ error: 'not_found' }))
    })
    await new Promise<void>((resolve) => mockServer.listen(0, '127.0.0.1', () => resolve()))
    const address = mockServer.address()
    const port = typeof address === 'object' && address ? address.port : 0
    mockBaseUrl = `http://127.0.0.1:${port}`
}

function queryDb<T>(sql: string, params: unknown[] = []): T[] {
    const sqlite = new Database(DB_PATH)
    try {
        return sqlite.prepare(sql).all(...params) as T[]
    } finally {
        sqlite.close()
    }
}

async function startOAuth(providerId = 'mock-oidc', callbackURL = '/feeds'): Promise<{ authorizeUrl: URL, stateCookies: string }> {
    const response = await fetch(url('/api/auth/sign-in/social'), {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: url('/') },
        body: JSON.stringify({ provider: providerId, callbackURL, disableRedirect: true }),
    })
    expect(response.ok).toBe(true)
    const body = await response.json() as { url: string, redirect: boolean }
    const stateCookies = response.headers.getSetCookie().map((cookie) => cookie.split(';')[0]).join('; ')
    return { authorizeUrl: new URL(body.url), stateCookies }
}

/** 模拟浏览器完整 OAuth 流程：sign-in/social → mock authorize → callback */
async function completeOAuthFlow(profile: MockProfile, callbackURL = '/feeds'): Promise<{ location: string, cookies: string, callbackUrl: string }> {
    currentProfile = profile
    const { authorizeUrl, stateCookies } = await startOAuth('mock-oidc', callbackURL)
    const authorizeResponse = await fetch(authorizeUrl, { redirect: 'manual' })
    expect(authorizeResponse.status).toBe(302)
    const providerRedirect = authorizeResponse.headers.get('location') ?? ''
    const callbackUrl = new URL(providerRedirect)
    const callbackResponse = await fetch(url(`${callbackUrl.pathname}${callbackUrl.search}`), {
        headers: { cookie: stateCookies },
        redirect: 'manual',
    })
    expect(callbackResponse.status).toBe(302)
    const cookies = callbackResponse.headers.getSetCookie().map((cookie) => cookie.split(';')[0]).join('; ')
    return {
        location: callbackResponse.headers.get('location') ?? '',
        cookies,
        callbackUrl: `${callbackUrl.pathname}${callbackUrl.search}`,
    }
}

if (existsSync(DB_PATH)) {
    rmSync(DB_PATH)
}
mkdirSync(DB_DIR, { recursive: true })
await startMockOidcProvider()

describe('OIDC 第三方登录与个人资料', async () => {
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
            HEALTH_CHECK_SECRET: 'oidc-health-check-secret',
            AUTH_RATE_LIMIT_MAX: '1000',
            RATE_LIMIT_AUTH_MAX_REQUESTS: '1000',
            RATE_LIMIT_MAX_REQUESTS: '1000',
            OIDC_ISSUER: mockBaseUrl,
            OIDC_CLIENT_ID: CLIENT_ID,
            OIDC_CLIENT_SECRET: CLIENT_SECRET,
            OIDC_PROVIDER_ID: 'mock-oidc',
            OIDC_DISPLAY_NAME: 'Mock OIDC',
        },
    })

    beforeAll(async () => {
        await $fetch('/api/health/database', { headers: { authorization: 'Bearer oidc-health-check-secret' } })
    })

    afterAll(async () => {
        await new Promise<void>((resolve) => mockServer?.close(() => resolve()))
        try {
            if (existsSync(DB_PATH)) {
                rmSync(DB_PATH)
            }
        } catch {
            // ignore
        }
    })

    it('配置后公开 provider 列表与登录/注册页展示第三方入口，且不泄露密钥', async () => {
        const providers = await $fetch<{ data: { providers: { providerId: string, name: string }[] } }>('/api/auth-providers')
        expect(providers.data.providers).toEqual([{ providerId: 'mock-oidc', name: 'Mock OIDC' }])
        const serialized = JSON.stringify(providers)
        expect(serialized).not.toContain(CLIENT_SECRET)
        expect(serialized).not.toContain(CLIENT_ID)

        const loginHtml = await $fetch<string>('/login', { responseType: 'text' })
        expect(loginHtml).toContain('使用 Mock OIDC 登录')
        const registerHtml = await $fetch<string>('/register', { responseType: 'text' })
        expect(registerHtml).toContain('使用 Mock OIDC 继续')
    })

    it('新用户 OIDC 登录自动建号并幂等绑定，会话不回传第三方 token', async () => {
        const profile: MockProfile = { sub: 'sub-new-user', email: 'oidc-new@example.com', name: 'OIDC New', email_verified: true }
        const first = await completeOAuthFlow(profile)
        expect(first.location).toContain('/feeds')
        const session = await $fetch<{ user: { id: string, email: string, name: string, role: string } }>('/api/auth/get-session', {
            headers: { cookie: first.cookies },
        })
        expect(session.user.email).toBe('oidc-new@example.com')
        expect(session.user.name).toBe('OIDC New')
        expect(session.user.role).toBe('user')
        const serializedSession = JSON.stringify(session)
        expect(serializedSession).not.toContain('mock-access-')
        expect(serializedSession).not.toContain('access_token')
        expect(serializedSession).not.toContain('refresh_token')

        const accounts = queryDb<{ provider_id: string, account_id: string }>(
            'SELECT provider_id, account_id FROM account WHERE user_id = ? ORDER BY provider_id',
            [session.user.id],
        )
        expect(accounts).toEqual([{ provider_id: 'mock-oidc', account_id: 'sub-new-user' }])

        // 同一 sub 再次登录复用同一用户，不重复创建账号
        const second = await completeOAuthFlow(profile)
        expect(second.location).toContain('/feeds')
        const secondSession = await $fetch<{ user: { id: string } }>('/api/auth/get-session', {
            headers: { cookie: second.cookies },
        })
        expect(secondSession.user.id).toBe(session.user.id)
        const userRows = queryDb<{ count: number }>('SELECT COUNT(*) AS count FROM "user" WHERE email = ?', ['oidc-new@example.com'])
        expect(userRows[0]?.count).toBe(1)
        const accountRows = queryDb<{ count: number }>('SELECT COUNT(*) AS count FROM account WHERE user_id = ? AND provider_id = ?', [session.user.id, 'mock-oidc'])
        expect(accountRows[0]?.count).toBe(1)
    })

    it('同邮箱已有密码账号时不自动合并，返回 account_not_linked 引导且不写入绑定', async () => {
        await $fetch('/api/auth/sign-up/email', {
            method: 'POST',
            headers: { origin: url('/') },
            body: { name: '本地用户', email: 'conflict@example.com', password: 'password123' },
        })
        const before = queryDb<{ id: string, name: string }>('SELECT id, name FROM "user" WHERE email = ?', ['conflict@example.com'])[0]!
        const result = await completeOAuthFlow({
            sub: 'sub-conflict',
            email: 'conflict@example.com',
            name: 'OIDC 覆盖名称',
            email_verified: true,
        })
        expect(result.location).toContain('/login')
        expect(result.location).toContain('error=account_not_linked')
        expect(result.cookies).not.toContain('session_token')

        const after = queryDb<{ id: string, name: string }>('SELECT id, name FROM "user" WHERE email = ?', ['conflict@example.com'])[0]!
        expect(after.id).toBe(before.id)
        expect(after.name).toBe('本地用户')
        const accounts = queryDb<{ provider_id: string }>('SELECT provider_id FROM account WHERE user_id = ? ORDER BY provider_id', [before.id])
        expect(accounts.map((row) => row.provider_id)).toEqual(['credential'])
        const count = queryDb<{ count: number }>('SELECT COUNT(*) AS count FROM "user" WHERE email = ?', ['conflict@example.com'])
        expect(count[0]?.count).toBe(1)
    })

    it('个人资料仅允许修改名称并校验输入，不能借机提权', async () => {
        const signIn = await fetch(url('/api/auth/sign-in/email'), {
            method: 'POST',
            headers: { 'content-type': 'application/json', origin: url('/') },
            body: JSON.stringify({ email: 'conflict@example.com', password: 'password123' }),
        })
        expect(signIn.ok).toBe(true)
        const cookie = signIn.headers.getSetCookie().map((value) => value.split(';')[0]).join('; ')

        const updated = await $fetch<{ data: { id: string, name: string } }>('/api/profile', {
            method: 'PUT',
            headers: { cookie, origin: url('/') },
            body: { name: '  新显示名称  ', role: 'admin', email: 'hacker@example.com' },
        })
        expect(updated.data.name).toBe('新显示名称')
        const session = await $fetch<{ user: { name: string, email: string, role: string } }>('/api/auth/get-session', { headers: { cookie } })
        expect(session.user.name).toBe('新显示名称')
        expect(session.user.email).toBe('conflict@example.com')
        expect(session.user.role).toBe('user')

        const empty = await $fetch('/api/profile', {
            method: 'PUT',
            headers: { cookie, origin: url('/') },
            body: { name: '   ' },
        }).catch((caught: unknown) => caught) as { statusCode?: number }
        expect(empty.statusCode).toBe(400)

        const tooLong = await $fetch('/api/profile', {
            method: 'PUT',
            headers: { cookie, origin: url('/') },
            body: { name: 'x'.repeat(101) },
        }).catch((caught: unknown) => caught) as { statusCode?: number }
        expect(tooLong.statusCode).toBe(400)

        const anonymous = await $fetch('/api/profile', {
            method: 'PUT',
            headers: { origin: url('/') },
            body: { name: '匿名' },
        }).catch((caught: unknown) => caught) as { statusCode?: number }
        expect(anonymous.statusCode).toBe(401)
    })
})
