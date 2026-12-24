/**
 * 本地 mock OIDC Provider（仅测试使用，不访问真实外网/真实 IdP）
 *
 * 提供 discovery / authorize / token / userinfo 四个端点，支持通过 setProfile 切换返回的用户资料。
 */
import { createServer, type Server } from 'node:http'

export interface MockOidcProfile {
    sub: string
    email: string
    name: string
    email_verified: boolean
}

export interface MockOidcProvider {
    baseUrl: string
    setProfile: (profile: MockOidcProfile) => void
    close: () => Promise<void>
}

export async function startMockOidcProvider(): Promise<MockOidcProvider> {
    let currentProfile: MockOidcProfile = {
        sub: 'sub-default',
        email: 'oidc-default@example.com',
        name: 'OIDC Default',
        email_verified: true,
    }
    const codeProfiles = new Map<string, MockOidcProfile>()
    const tokenProfiles = new Map<string, MockOidcProfile>()
    let codeCounter = 0
    let baseUrl = ''

    const server: Server = createServer((req, res) => {
        const requestUrl = new URL(req.url ?? '/', baseUrl)
        if (requestUrl.pathname === '/.well-known/openid-configuration') {
            res.writeHead(200, { 'content-type': 'application/json' })
            res.end(JSON.stringify({
                issuer: baseUrl,
                authorization_endpoint: `${baseUrl}/authorize`,
                token_endpoint: `${baseUrl}/token`,
                userinfo_endpoint: `${baseUrl}/userinfo`,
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

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()))
    const address = server.address()
    const port = typeof address === 'object' && address ? address.port : 0
    baseUrl = `http://127.0.0.1:${port}`
    return {
        baseUrl,
        setProfile: (profile: MockOidcProfile) => {
            currentProfile = profile
        },
        close: () => new Promise<void>((resolve) => server.close(() => resolve())),
    }
}
