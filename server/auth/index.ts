import { betterAuth } from 'better-auth'
import { getDatabase } from '../utils/database'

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
                before: async (user) => {
                    return {
                        data: {
                            ...user,
                            createdAt: new Date(),
                            updatedAt: new Date(),
                        },
                    }
                },
            },
        },
    },
})
