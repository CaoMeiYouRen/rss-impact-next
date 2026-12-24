import type { NitroErrorHandler } from 'nitropack'
import { getHeader, send, setResponseHeaders, setResponseStatus } from 'h3'
import { errorResponse } from './utils/api-response'
import { resolveApiErrorPayload } from './utils/error-payload'
import { resolveApiErrorLocale } from './utils/error-localization'
import { logger } from './utils/logger'
import { sanitizeLogText } from './utils/log-sanitize'

/**
 * 全局错误处理器：/api/* 统一 envelope + Accept-Language 本地化；非 API 路径沿用 Nitro 默认错误页。
 */
const errorHandler: NitroErrorHandler = async (error, event, options) => {
    const pathname = event.path.split('?')[0] ?? event.path
    if (!pathname.startsWith('/api/')) {
        const res = await options.defaultHandler(error, event)
        setResponseHeaders(event, res.headers)
        setResponseStatus(event, res.status, res.statusText)
        await send(event, typeof res.body === 'string' ? res.body : JSON.stringify(res.body))
        return
    }

    const locale = resolveApiErrorLocale(getHeader(event, 'accept-language'))
    const isProduction = process.env.NODE_ENV === 'production'
    const payload = resolveApiErrorPayload(error, locale)
    const rawError = error as { stack?: string }

    logger.error('[API Error]', {
        path: pathname,
        method: event.method,
        error: {
            // 日志记录原始错误消息（脱敏），避免本地化/回退后丢失排查线索
            message: sanitizeLogText(payload.rawMessage || payload.message, 500),
            // 生产环境不记录堆栈信息，避免敏感信息泄露
            ...(isProduction ? {} : { stack: rawError.stack }),
            statusCode: payload.statusCode,
        },
    })

    setResponseHeaders(event, {
        'content-type': 'application/json; charset=utf-8',
    })
    setResponseStatus(event, payload.statusCode)
    await send(event, JSON.stringify(errorResponse(payload.code, payload.message, payload.data)))
}

export default errorHandler
