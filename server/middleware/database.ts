import { defineEventHandler } from 'h3'
import { getDatabase } from '@/server/database'
import { logger } from '@/server/utils/logger'

let databaseReadyPromise: Promise<void> | null = null

function ensureDatabaseReady(): Promise<void> {
    if (databaseReadyPromise === null) {
        const ready = getDatabase().then(() => {
            logger.info('数据库迁移与初始化完成')
        }).catch((error: unknown) => {
            databaseReadyPromise = null
            logger.error('数据库启动初始化失败:', error)
            throw error
        })
        databaseReadyPromise = ready
    }
    return databaseReadyPromise
}

/**
 * 生产环境显式开启 DB_MIGRATIONS_RUN=true（或开发环境）时，在首个请求进入路由前完成
 * TypeORM 迁移，避免 Better-Auth 等模块先于建表初始化导致 schema mismatch。
 */
export default defineEventHandler(async () => {
    const shouldRun = process.env.DB_MIGRATIONS_RUN === 'true' || process.env.NODE_ENV !== 'production'
    if (!shouldRun) {
        return
    }
    await ensureDatabaseReady()
})
