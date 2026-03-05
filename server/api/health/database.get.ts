import { defineEventHandler, setResponseStatus } from 'h3'
import { getDatabase } from '../../utils/database'
import { successResponse, errorResponse } from '../../utils/api-response'
import { logger } from '../../utils/logger'

export default defineEventHandler(async (event) => {
    try {
        // 获取数据库连接
        const dataSource = await getDatabase()

        // 测试数据库连接
        const isConnected = dataSource.isInitialized

        // 获取数据库类型
        const dbType = process.env.DATABASE_TYPE ?? 'sqlite'

        return successResponse({
            connected: isConnected,
            databaseType: dbType,
            timestamp: new Date().toISOString(),
        }, '数据库连接正常')
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : '未知错误'
        logger.error('Database health check failed:', error)
        setResponseStatus(event, 500)
        return errorResponse(500, '数据库连接失败', {
            error: message,
        })
    }
})
