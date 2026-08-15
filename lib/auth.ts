import { betterAuth } from 'better-auth'
import { validateConfig } from '@/server/utils/config'
import { getDatabase } from '@/server/database'

// 启动时验证环境变量配置
validateConfig()

export const auth = betterAuth({
    database: {
        db: () => getDatabase(),
        type: (process.env.DATABASE_TYPE as 'sqlite' | 'postgres' | 'mysql') || 'sqlite',
    },
    emailAndPassword: {
        enabled: true,
    },
    advanced: {
        cookiePrefix: 'rss-impact',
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
