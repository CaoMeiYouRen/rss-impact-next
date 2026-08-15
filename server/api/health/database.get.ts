import { defineEventHandler, setResponseStatus, getHeader, createError } from 'h3'
import { getDatabase } from '@/server/database'
import { successResponse, errorResponse } from '@/server/utils/api-response'
import { logger } from '@/server/utils/logger'

export default defineEventHandler(async (event) => {
    // 健康检查访问控制
    const authHeader = getHeader(event, 'authorization')
    const expectedToken = process.env.HEALTH_CHECK_SECRET
    const isProduction = process.env.NODE_ENV === 'production'

    // 如果设置了健康检查密钥，则验证 Bearer Token
    if (expectedToken) {
        const token = authHeader?.replace('Bearer ', '')
        if (token !== expectedToken) {
            // 记录未授权访问尝试
            const clientIp = getHeader(event, 'x-forwarded-for')
                ?? getHeader(event, 'x-real-ip')
                ?? event.node?.req?.socket?.remoteAddress
                ?? 'unknown'
            logger.warn(`Unauthorized health check access attempt from IP: ${clientIp}`)
            throw createError({
                statusCode: 401,
                message: 'Unauthorized',
            })
        }
    } else if (isProduction) {
        // 生产环境未设置密钥时拒绝访问
        logger.error('HEALTH_CHECK_SECRET is not set in production environment')
        throw createError({
            statusCode: 503,
            message: 'Service Unavailable - Health check not configured',
        })
    }
    // 开发环境未设置密钥时允许访问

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
