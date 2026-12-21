import type { NitroErrorHandler } from 'nitropack'
import { setResponseStatus } from 'h3'
import { ZodError } from 'zod'
import { errorResponse } from './utils/api-response'
import { AppError } from './utils/errors'
import { logger } from './utils/logger'
import { sanitizeLogText } from './utils/log-sanitize'

/**
 * 全局错误处理器
 */
const errorHandler: NitroErrorHandler = (error, event) => {
    const isProduction = process.env.NODE_ENV === 'production'

    logger.error('[API Error]', {
        path: event.path.split('?')[0],
        method: event.method,
        error: {
            message: sanitizeLogText(error.message, 500),
            // 生产环境不记录堆栈信息，避免敏感信息泄露
            ...(isProduction ? {} : { stack: error.stack }),
            statusCode: error.statusCode,
        },
    })

    // 处理 AppError
    if (error instanceof AppError) {
        setResponseStatus(event, error.statusCode)
        event.node.res.end(JSON.stringify(errorResponse(error.code, error.message, error.data)))
        return
    }

    // 处理 Zod 验证错误
    if (error instanceof ZodError) {
        const errors = error.issues.map((issue) => ({
            field: issue.path.join('.'),
            message: issue.message,
        }))
        setResponseStatus(event, 400)
        event.node.res.end(JSON.stringify(errorResponse(400, '参数验证失败', { errors })))
        return
    }

    // 处理 H3 错误
    if ('statusCode' in error && typeof error.statusCode === 'number') {
        const statusMessage = 'statusMessage' in error && typeof error.statusMessage === 'string'
            ? error.statusMessage
            : '请求失败'

        setResponseStatus(event, error.statusCode)
        event.node.res.end(JSON.stringify(errorResponse(
            error.statusCode,
            statusMessage,
        )))
        return
    }

    // 未知错误
    setResponseStatus(event, 500)
    event.node.res.end(JSON.stringify(errorResponse(500, '服务内部错误')))
}

export default errorHandler
