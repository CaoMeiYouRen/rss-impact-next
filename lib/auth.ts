import { betterAuth } from 'better-auth'
import { createAuthDb } from './auth-db'
import { validateConfig } from '@/server/utils/config'

// 启动时验证环境变量配置
validateConfig()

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
