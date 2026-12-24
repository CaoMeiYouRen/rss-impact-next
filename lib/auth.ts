import { betterAuth } from 'better-auth'
import { genericOAuth } from 'better-auth/plugins'
import { createAuthDb } from './auth-db'
import { validateConfig } from '@/server/utils/config'
import { resolveOidcConfig } from '@/server/utils/oidc'
import { applyLegacyEnvAliases } from '@/server/utils/env-compat'

// 兼容旧版环境变量（新变量优先），再验证配置
applyLegacyEnvAliases()
validateConfig()

const oidcConfig = resolveOidcConfig()

export const auth = betterAuth({
    database: {
        db: createAuthDb(),
        type: (process.env.DATABASE_TYPE as 'sqlite' | 'postgres' | 'mysql') || 'sqlite',
        // 认证表已由 TypeORM 迁移创建（server/migrations/InitialSchema），关闭自动迁移避免双重建表
        autoMigrate: false,
    },
    user: {
        // 列名映射：TypeORM namingStrategy 生成 snake_case 列
        fields: {
            emailVerified: 'email_verified',
            createdAt: 'created_at',
            updatedAt: 'updated_at',
        },
        additionalFields: {
            role: {
                type: 'string',
                required: false,
                defaultValue: 'user',
                input: false,
            },
        },
    },
    session: {
        fields: {
            expiresAt: 'expires_at',
            ipAddress: 'ip_address',
            userAgent: 'user_agent',
            userId: 'user_id',
            createdAt: 'created_at',
            updatedAt: 'updated_at',
        },
    },
    account: {
        // 禁止按邮箱自动合并/隐式绑定第三方账号，避免账号接管；同邮箱未绑定账号时返回明确错误引导
        accountLinking: {
            disableImplicitLinking: true,
        },
        fields: {
            accountId: 'account_id',
            providerId: 'provider_id',
            userId: 'user_id',
            accessToken: 'access_token',
            refreshToken: 'refresh_token',
            idToken: 'id_token',
            accessTokenExpiresAt: 'access_token_expires_at',
            refreshTokenExpiresAt: 'refresh_token_expires_at',
            createdAt: 'created_at',
            updatedAt: 'updated_at',
        },
    },
    verification: {
        fields: {
            expiresAt: 'expires_at',
            createdAt: 'created_at',
            updatedAt: 'updated_at',
        },
    },
    emailAndPassword: {
        enabled: true,
        disableSignUp: process.env.DISABLE_REGISTRATION === 'true',
    },
    // OAuth 回调失败重定向到登录页并携带 error 查询参数，由登录页展示本地化提示
    onAPIError: {
        errorURL: '/login',
    },
    plugins: oidcConfig
        ? [genericOAuth({
            config: [{
                providerId: oidcConfig.providerId,
                name: oidcConfig.displayName,
                clientId: oidcConfig.clientId,
                clientSecret: oidcConfig.clientSecret,
                discoveryUrl: oidcConfig.discoveryUrl,
                scopes: oidcConfig.scopes,
                disableSignUp: process.env.DISABLE_REGISTRATION === 'true',
            }],
        })]
        : [],
    advanced: {
        cookiePrefix: 'rss-impact',
        ipAddress: {
            // 由 server/middleware/client-ip.ts 覆盖写入的可信客户端 IP，避免伪造 X-Forwarded-For
            ipAddressHeaders: ['x-rss-impact-client-ip'],
        },
    },
    rateLimit: {
        // 统一由 server/middleware/rate-limit.ts 基于可信客户端 IP 执行认证限流，
        // 关闭内置限流避免其读取不到 SSR 内部请求 IP 时回退共享桶
        enabled: false,
    },
    databaseHooks: {
        user: {
            create: {
                // eslint-disable-next-line @typescript-eslint/require-await
                before: async (user) => ({
                    data: {
                        ...user,
                        createdAt: new Date(),
                        updatedAt: new Date(),
                    },
                }),
            },
        },
    },
})
