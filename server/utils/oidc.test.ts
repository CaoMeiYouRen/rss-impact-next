import { describe, expect, it } from 'vitest'
import { getPublicOidcProviders, hasAnyOidcEnv, resolveOidcConfig } from './oidc'

describe('OIDC 配置解析', () => {
    it('未配置或字段不完整时返回 null（保持仅密码登录现状）', () => {
        expect(resolveOidcConfig({})).toBeNull()
        expect(resolveOidcConfig({ OIDC_CLIENT_ID: 'id', OIDC_CLIENT_SECRET: 'secret' })).toBeNull()
        expect(resolveOidcConfig({ OIDC_ISSUER: 'https://idp.example.com', OIDC_CLIENT_ID: 'id' })).toBeNull()
        expect(resolveOidcConfig({ OIDC_ISSUER: 'https://idp.example.com', OIDC_CLIENT_SECRET: 'secret' })).toBeNull()
        expect(hasAnyOidcEnv({ OIDC_CLIENT_ID: 'id' })).toBe(true)
        expect(hasAnyOidcEnv({})).toBe(false)
    })

    it('根据 issuer 派生 discovery 地址并支持 Auth0/自定义 provider 名称', () => {
        const config = resolveOidcConfig({
            OIDC_ISSUER: 'https://example.auth0.com/',
            OIDC_CLIENT_ID: 'client-id',
            OIDC_CLIENT_SECRET: 'client-secret',
            OIDC_PROVIDER_ID: 'Auth0 Main',
            OIDC_DISPLAY_NAME: 'Auth0',
            OIDC_SCOPES: 'openid email profile offline_access',
        })
        expect(config).toEqual({
            providerId: 'auth0-main',
            displayName: 'Auth0',
            clientId: 'client-id',
            clientSecret: 'client-secret',
            discoveryUrl: 'https://example.auth0.com/.well-known/openid-configuration',
            scopes: ['openid', 'email', 'profile', 'offline_access'],
        })
    })

    it('显式 discovery URL 优先，默认 providerId/名称/scopes', () => {
        const config = resolveOidcConfig({
            OIDC_DISCOVERY_URL: 'https://idp.example.com/.well-known/openid-configuration',
            OIDC_CLIENT_ID: 'client-id',
            OIDC_CLIENT_SECRET: 'client-secret',
        })
        expect(config).toMatchObject({
            providerId: 'oidc',
            displayName: 'OIDC',
            discoveryUrl: 'https://idp.example.com/.well-known/openid-configuration',
            scopes: ['openid', 'email', 'profile'],
        })
    })

    it('拒绝非法协议与生产环境非本机明文端点', () => {
        const base = { OIDC_CLIENT_ID: 'id', OIDC_CLIENT_SECRET: 'secret' }
        expect(resolveOidcConfig({ ...base, OIDC_ISSUER: 'ftp://idp.example.com' })).toBeNull()
        expect(resolveOidcConfig({ ...base, OIDC_ISSUER: 'not-a-url' })).toBeNull()
        expect(resolveOidcConfig({ ...base, OIDC_ISSUER: 'http://idp.example.com', NODE_ENV: 'production' })).toBeNull()
        expect(resolveOidcConfig({ ...base, OIDC_ISSUER: 'http://127.0.0.1:8080', NODE_ENV: 'production' })).not.toBeNull()
        expect(resolveOidcConfig({ ...base, OIDC_ISSUER: 'http://idp.example.com', NODE_ENV: 'development' })).not.toBeNull()
    })

    it('公开 provider 列表仅包含 providerId 与展示名，不泄露密钥', () => {
        const providers = getPublicOidcProviders({
            OIDC_ISSUER: 'https://idp.example.com',
            OIDC_CLIENT_ID: 'client-id',
            OIDC_CLIENT_SECRET: 'super-secret',
            OIDC_PROVIDER_ID: 'oidc',
            OIDC_DISPLAY_NAME: '公司 SSO',
        })
        expect(providers).toEqual([{ providerId: 'oidc', name: '公司 SSO' }])
        expect(JSON.stringify(providers)).not.toContain('super-secret')
        expect(JSON.stringify(providers)).not.toContain('client-id')
        expect(getPublicOidcProviders({})).toEqual([])
    })
})
