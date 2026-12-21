import { timingSafeEqual } from 'node:crypto'
import { defineEventHandler, setResponseStatus, getHeader, createError } from 'h3'
import { getDatabase } from '@/server/database'
import { successResponse, errorResponse } from '@/server/utils/api-response'
import { logger } from '@/server/utils/logger'
import { getClientIp } from '@/server/utils/client-ip'
import { sanitizeLogText } from '@/server/utils/log-sanitize'

function tokensEqual(provided: string, expected: string): boolean {
    const providedBuffer = Buffer.from(provided)
    const expectedBuffer = Buffer.from(expected)
    if (providedBuffer.length !== expectedBuffer.length) {
        // 仍执行一次固定时间比较，减少长度侧信道
        timingSafeEqual(expectedBuffer, expectedBuffer)
        return false
    }
    return timingSafeEqual(providedBuffer, expectedBuffer)
}

export default defineEventHandler(async (event) => {
    const authHeader = getHeader(event, 'authorization')
    const expectedToken = process.env.HEALTH_CHECK_SECRET
    const isProduction = process.env.NODE_ENV === 'production'

    if (expectedToken) {
        const match = typeof authHeader === 'string' ? /^Bearer\s+(.+)$/i.exec(authHeader.trim()) : null
        const token = match?.[1] ?? ''
        if (!tokensEqual(token, expectedToken)) {
            logger.warn(`Unauthorized health check access attempt from IP: ${getClientIp(event)}`)
            throw createError({
                statusCode: 401,
                message: 'Unauthorized',
            })
        }
    } else if (isProduction) {
        logger.error('HEALTH_CHECK_SECRET is not set in production environment')
        throw createError({
            statusCode: 503,
            message: 'Service Unavailable - Health check not configured',
        })
    }

    try {
        const dataSource = await getDatabase()
        return successResponse({
            connected: dataSource.isInitialized,
            timestamp: new Date().toISOString(),
        }, '数据库连接正常')
    } catch (error: unknown) {
        logger.error(`Database health check failed: ${sanitizeLogText(error, 300)}`)
        setResponseStatus(event, 500)
        return errorResponse(500, '数据库连接失败')
    }
})
