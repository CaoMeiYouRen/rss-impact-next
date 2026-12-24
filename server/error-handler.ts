import type { NitroErrorHandler } from 'nitropack'
import { getHeader, send, setResponseHeaders, setResponseStatus } from 'h3'
import { ZodError } from 'zod'
import { errorResponse } from './utils/api-response'
import { AppError } from './utils/errors'
import {
    getValidationErrorMessage,
    localizeApiErrorMessage,
    localizeValidationMessage,
    resolveApiErrorLocale,
} from './utils/error-localization'
import { logger } from './utils/logger'
import { sanitizeLogText } from './utils/log-sanitize'

function unwrapEnvelopeData(value: unknown): unknown {
    if (value && typeof value === 'object'
        && typeof (value as { code?: unknown }).code === 'number'
        && typeof (value as { message?: unknown }).message === 'string'
        && 'timestamp' in value) {
        return (value as { data?: unknown }).data
    }
    return value
}

function normalizeStatusCode(value: unknown): number | null {
    return typeof value === 'number' && Number.isInteger(value) && value >= 400 && value <= 599
        ? value
        : null
}

function localizeValidationErrorsData(data: unknown, locale: ReturnType<typeof resolveApiErrorLocale>): unknown {
    if (!data || typeof data !== 'object' || !Array.isArray((data as { errors?: unknown }).errors)) {
        return data
    }
    const errors = (data as { errors: unknown[] }).errors.map((item) => {
        if (!item || typeof item !== 'object') {
            return item
        }
        const record = item as { message?: unknown, field?: unknown }
        if (typeof record.message !== 'string') {
            return item
        }
        return {
            ...record,
            message: localizeValidationMessage(record.message, undefined, locale),
        }
    })
    return { ...(data as Record<string, unknown>), errors }
}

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
    const rawError = error as unknown as {
        statusCode?: unknown
        code?: unknown
        message?: unknown
        data?: unknown
        stack?: string
    }
    const statusCode = error instanceof AppError
        ? normalizeStatusCode(error.statusCode) ?? 500
        : normalizeStatusCode(rawError.statusCode) ?? 500
    const errorCode = error instanceof AppError
        ? error.code
        : statusCode

    let message: string
    let data: unknown
    if (error instanceof AppError) {
        message = localizeApiErrorMessage(error.message, statusCode, locale)
        data = error.data
    } else if (error instanceof ZodError) {
        message = getValidationErrorMessage(locale)
        data = {
            errors: error.issues.map((issue) => ({
                field: issue.path.join('.'),
                message: localizeValidationMessage(issue.message, issue.code, locale),
            })),
        }
    } else {
        const rawMessage = typeof rawError.message === 'string' ? rawError.message : undefined
        message = localizeApiErrorMessage(rawMessage, statusCode, locale)
        data = localizeValidationErrorsData(unwrapEnvelopeData(rawError.data), locale)
    }

    logger.error('[API Error]', {
        path: pathname,
        method: event.method,
        error: {
            message: sanitizeLogText(message, 500),
            // 生产环境不记录堆栈信息，避免敏感信息泄露
            ...(isProduction ? {} : { stack: rawError.stack }),
            statusCode,
        },
    })

    setResponseHeaders(event, {
        'content-type': 'application/json; charset=utf-8',
    })
    setResponseStatus(event, statusCode)
    await send(event, JSON.stringify(errorResponse(errorCode, message, data)))
}

export default errorHandler
