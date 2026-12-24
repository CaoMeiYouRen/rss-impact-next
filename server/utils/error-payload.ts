import { ZodError } from 'zod'
import { AppError } from './errors'
import {
    getValidationErrorMessage,
    isKnownApiErrorMessage,
    localizeApiErrorMessage,
    localizeValidationMessage,
    type ApiErrorLocale,
} from './error-localization'

interface ErrorEnvelope {
    code: number
    message: string
    data?: unknown
    timestamp?: string
}

interface RawErrorLike {
    statusCode?: unknown
    code?: unknown
    message?: unknown
    data?: unknown
    stack?: string
}

export interface ApiErrorPayload {
    statusCode: number
    code: number
    message: string
    data?: unknown
    /** 脱敏前的原始错误消息（仅用于服务端日志，不返回客户端） */
    rawMessage: string
}

function isErrorEnvelope(value: unknown): value is ErrorEnvelope {
    return value !== null
        && typeof value === 'object'
        && typeof (value as { code?: unknown }).code === 'number'
        && typeof (value as { message?: unknown }).message === 'string'
        && 'timestamp' in value
}

function normalizeStatusCode(value: unknown): number | null {
    return typeof value === 'number' && Number.isInteger(value) && value >= 400 && value <= 599
        ? value
        : null
}

/** 仅保留校验错误 envelope 的 field/message，丢弃其余字段 */
function sanitizeValidationErrorsData(
    data: unknown,
    locale: ApiErrorLocale,
): { errors: { field: string, message: string }[] } | undefined {
    if (!data || typeof data !== 'object' || !Array.isArray((data as { errors?: unknown }).errors)) {
        return undefined
    }
    const errors = (data as { errors: unknown[] }).errors
        .filter((item): item is { field?: unknown, message?: unknown } => Boolean(item) && typeof item === 'object')
        .map((item) => ({
            field: typeof item.field === 'string' ? item.field : '',
            message: typeof item.message === 'string'
                ? localizeValidationMessage(item.message, undefined, locale)
                : localizeValidationMessage(undefined, undefined, locale),
        }))
    return { errors }
}

/**
 * 将任意错误解析为可安全返回给客户端的 API 错误载荷。
 *
 * - AppError：受控应用错误，允许本地化展示其消息（5xx 不回传 data）
 * - ZodError：校验错误，返回本地化的 issues
 * - 带本项目统一 envelope 的 createError：仅展示已登记文案，data 只保留校验 errors
 * - 其它未知错误：一律回退状态码通用文案，不回显原始 message/data
 */
export function resolveApiErrorPayload(error: unknown, locale: ApiErrorLocale): ApiErrorPayload {
    const rawError = error as RawErrorLike
    const statusCode = error instanceof AppError
        ? normalizeStatusCode(error.statusCode) ?? 500
        : normalizeStatusCode(rawError.statusCode) ?? 500
    const code = error instanceof AppError
        ? error.code
        : statusCode
    const rawMessage = typeof rawError.message === 'string' ? rawError.message : ''

    if (error instanceof AppError) {
        return {
            statusCode,
            code,
            message: localizeApiErrorMessage(error.message, statusCode, locale),
            data: statusCode >= 500 ? undefined : error.data,
            rawMessage,
        }
    }

    if (error instanceof ZodError) {
        return {
            statusCode,
            code,
            message: getValidationErrorMessage(locale),
            data: {
                errors: error.issues.map((issue) => ({
                    field: issue.path.join('.'),
                    message: localizeValidationMessage(issue.message, issue.code, locale),
                })),
            },
            rawMessage,
        }
    }

    const envelope = rawError.data
    if (isErrorEnvelope(envelope)) {
        const candidate = envelope.message.trim() ? envelope.message : rawMessage
        const message = isKnownApiErrorMessage(candidate)
            ? localizeApiErrorMessage(candidate, statusCode, locale)
            : localizeApiErrorMessage(undefined, statusCode, locale)
        return {
            statusCode,
            code,
            message,
            data: statusCode >= 500 ? undefined : sanitizeValidationErrorsData(envelope.data, locale),
            rawMessage,
        }
    }

    if (isKnownApiErrorMessage(rawMessage)) {
        return {
            statusCode,
            code,
            message: localizeApiErrorMessage(rawMessage, statusCode, locale),
            rawMessage,
        }
    }

    return {
        statusCode,
        code,
        message: localizeApiErrorMessage(undefined, statusCode, locale),
        rawMessage,
    }
}
