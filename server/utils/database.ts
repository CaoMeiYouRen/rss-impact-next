import type { DataSource } from 'typeorm'
import { getDataSource } from '../config/database'
import { logger } from './logger'

let isConnected = false

/**
 * 初始化数据库连接
 */
export async function initializeDatabase(): Promise<DataSource> {
    if (isConnected) {
        return getDataSource()
    }

    try {
        const dataSource = await getDataSource()
        isConnected = true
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
    if (isConnected) {
        const dataSource = await getDataSource()
        await dataSource.destroy()
        isConnected = false
        logger.info('Database connection closed')
    }
}

export { getDataSource as getDatabase }
