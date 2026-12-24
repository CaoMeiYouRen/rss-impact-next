import { describe, expect, it } from 'vitest'
import { applyLegacyEnvAliases, resolveLegacyEnvAliases } from './env-compat'

describe('旧版环境变量兼容映射', () => {
    it('映射旧数据库/认证/注册变量且不覆盖已有新变量', () => {
        const env: NodeJS.ProcessEnv = {
            DATABASE_HOST: 'db.old.example.com',
            DATABASE_PORT: '3307',
            DATABASE_USERNAME: 'legacy',
            DATABASE_PASSWORD: 'legacy-secret',
            DATABASE_DATABASE: 'legacy_db',
            SESSION_SECRET: 'legacy-session-secret',
            BASE_URL: 'https://old.example.com',
            ENABLE_REGISTER: 'false',
            DB_HOST: 'new.example.com',
        }
        const aliases = resolveLegacyEnvAliases(env)
        expect(aliases).toMatchObject({
            DB_PORT: '3307',
            DB_USER: 'legacy',
            DB_PASSWORD: 'legacy-secret',
            DB_NAME: 'legacy_db',
            BETTER_AUTH_SECRET: 'legacy-session-secret',
            BETTER_AUTH_URL: 'https://old.example.com',
            DISABLE_REGISTRATION: 'true',
        })
        expect(aliases.DB_HOST).toBeUndefined()
        const applied = applyLegacyEnvAliases(env)
        expect(applied).toContain('DB_PORT')
        expect(env.DB_HOST).toBe('new.example.com')
        expect(env.DB_PORT).toBe('3307')
        expect(env.DISABLE_REGISTRATION).toBe('true')
        expect(env.BETTER_AUTH_SECRET).toBe('legacy-session-secret')
    })

    it('ENABLE_REGISTER=true 反转映射为 DISABLE_REGISTRATION=false', () => {
        expect(resolveLegacyEnvAliases({ ENABLE_REGISTER: 'true' }).DISABLE_REGISTRATION).toBe('false')
        expect(resolveLegacyEnvAliases({ ENABLE_REGISTER: 'false' }).DISABLE_REGISTRATION).toBe('true')
        expect(resolveLegacyEnvAliases({ ENABLE_REGISTER: 'yes' }).DISABLE_REGISTRATION).toBeUndefined()
        expect(resolveLegacyEnvAliases({ ENABLE_REGISTER: 'true', DISABLE_REGISTRATION: 'true' }).DISABLE_REGISTRATION).toBeUndefined()
    })

    it('旧 Auth0 配置映射到 OIDC（providerId 默认 auth0 以匹配迁移账号）', () => {
        const aliases = resolveLegacyEnvAliases({
            AUTH0_ISSUER_BASE_URL: 'https://tenant.auth0.com',
            AUTH0_CLIENT_ID: 'client-id',
            AUTH0_SECRET: 'client-secret',
        })
        expect(aliases).toMatchObject({
            OIDC_ISSUER: 'https://tenant.auth0.com',
            OIDC_CLIENT_ID: 'client-id',
            OIDC_CLIENT_SECRET: 'client-secret',
            OIDC_PROVIDER_ID: 'auth0',
            OIDC_DISPLAY_NAME: 'Auth0',
        })
        expect(resolveLegacyEnvAliases({
            AUTH0_ISSUER_BASE_URL: 'https://tenant2.auth0.com',
            OIDC_ISSUER: 'https://explicit.example.com',
            OIDC_CLIENT_ID: 'new-id',
            OIDC_CLIENT_SECRET: 'new-secret',
        })).toEqual({})
        // 旧 AUTH0_BASE_URL 是应用基础地址，不能当作 OIDC issuer
        expect(resolveLegacyEnvAliases({
            AUTH0_BASE_URL: 'https://app.example.com',
            AUTH0_CLIENT_ID: 'old-id',
            AUTH0_SECRET: 'old-secret',
        })).toEqual({
            OIDC_CLIENT_ID: 'old-id',
            OIDC_CLIENT_SECRET: 'old-secret',
            OIDC_PROVIDER_ID: 'auth0',
            OIDC_DISPLAY_NAME: 'Auth0',
        })
        expect(resolveLegacyEnvAliases({
            AUTH0_BASE_URL: 'https://app.example.com',
            AUTH0_CLIENT_ID: 'old-id',
            AUTH0_SECRET: 'old-secret',
            OIDC_ISSUER: 'https://new-idp.example.com',
            OIDC_CLIENT_ID: 'new-id',
            OIDC_CLIENT_SECRET: 'new-secret',
        })).toEqual({})
        expect(resolveLegacyEnvAliases({
            AUTH0_BASE_URL: 'https://app.example.com',
            AUTH0_CLIENT_ID: 'old-id',
            AUTH0_SECRET: 'old-secret',
            OIDC_ISSUER: 'https://new-idp.example.com',
        }).OIDC_PROVIDER_ID).toBeUndefined()
    })

    it('无旧变量时不产生映射，且结果不包含任何取值日志', () => {
        expect(resolveLegacyEnvAliases({})).toEqual({})
        const env: NodeJS.ProcessEnv = {}
        expect(applyLegacyEnvAliases(env)).toEqual([])
        expect(env).toEqual({})
    })
})
