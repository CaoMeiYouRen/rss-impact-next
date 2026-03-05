import type { DataSource } from 'typeorm'
import { getDataSource } from '../config/database'
import { logger } from './logger'

/**
 * 初始化数据库连接
 */
export async function initializeDatabase(): Promise<DataSource> {
    try {
        const dataSource = await getDataSource()
        logger.success('Database connection established')
        return dataSource
    } catch (error) {
        logger.error('Database connection failed:', error)
        throw error
    }
}

/**
 * 关闭数据库连接
 */
export async function closeDatabase(): Promise<void> {
    const dataSource = await getDataSource()
    if (dataSource.isInitialized) {
        await dataSource.destroy()
        logger.info('Database connection closed')
    }
}

export { getDataSource as getDatabase }
