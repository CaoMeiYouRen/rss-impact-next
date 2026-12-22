/**
 * Hook 日志脱敏与截断工具
 *
 * - 递归按敏感 key 正则替换为 [REDACTED]（headers/body/嵌套对象/数组）
 * - 写入日志前按 UTF-8 字节数截断（默认 8KB）并标记已截断
 * - 错误日志只保留可操作摘要，不保存请求配置、堆栈或未脱敏响应体
 */
import { sanitizeLogText } from '@/server/utils/log-sanitize'
import { isSsrfBlockedError } from '@/lib/outbound/request'

export const REDACTED_VALUE = '[REDACTED]'
export const LOG_SAVE_MAX_BYTES = 8 * 1024

export const SENSITIVE_KEY_PATTERN = /(?:^|[-_])(?:authorization|cookie|token|secret|password|passwd|key|pass|pwd|auth)(?:$|[-_])|(?:api|forward|private|access|secret|send)[-_]?key|(?:access|refresh|auth|api|session)[-_]?token|webhook/iu

/** 将 camelCase 归一为 snake_case，兼容 remoteForwardKey / apiKey 等命名 */
function normalizeKeyForSensitiveCheck(key: string): string {
    return String(key)
        .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
        .toLowerCase()
}

export function isSensitiveKey(key: string): boolean {
    const normalized = normalizeKeyForSensitiveCheck(key)
    return SENSITIVE_KEY_PATTERN.test(normalized)
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
    if (!value || typeof value !== 'object') {
        return false
    }
    const prototype: unknown = Object.getPrototypeOf(value)
    return prototype === Object.prototype || prototype === null
}

function normalizeError(value: Error): Record<string, unknown> {
    const errno = value as Error & { code?: unknown, statusCode?: unknown, status?: unknown }
    const result: Record<string, unknown> = {
        name: value.name,
        message: sanitizeLogText(value.message, 512),
    }
    if (typeof errno.code === 'string' || typeof errno.code === 'number') {
        result.code = errno.code
    }
    if (typeof errno.statusCode === 'number') {
        result.statusCode = errno.statusCode
    }
    if (typeof errno.status === 'number') {
        result.status = errno.status
    }
    return result
}

function redactInternal(value: unknown, seen: WeakSet<object>, depth: number): unknown {
    if (depth > 12) {
        return '[MaxDepth]'
    }
    if (value === null || value === undefined) {
        return value
    }
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') {
        return value
    }
    if (value instanceof Date) {
        return value.toISOString()
    }
    if (value instanceof Error) {
        return redactInternal(normalizeError(value), seen, depth + 1)
    }
    if (typeof value === 'object') {
        if (seen.has(value)) {
            return '[Circular]'
        }
        seen.add(value)
        if (Array.isArray(value)) {
            const result = value.map((item) => redactInternal(item, seen, depth + 1))
            seen.delete(value)
            return result
        }
        if (isPlainObject(value)) {
            const result: Record<string, unknown> = {}
            for (const [key, item] of Object.entries(value)) {
                if (isSensitiveKey(key)) {
                    result[key] = item === undefined || item === null ? item : REDACTED_VALUE
                } else {
                    result[key] = redactInternal(item, seen, depth + 1)
                }
            }
            seen.delete(value)
            return result
        }
        seen.delete(value)
    }
    try {
        return JSON.stringify(value) ?? '[Unserializable]'
    } catch {
        return '[Unserializable]'
    }
}

/** 递归脱敏敏感 key（headers / body / 嵌套对象），不修改原对象 */
export function redactSensitiveData(value: unknown): unknown {
    return redactInternal(value, new WeakSet<object>(), 0)
}

function byteLength(value: string): number {
    return new TextEncoder().encode(value).byteLength
}

function truncateStringByBytes(value: string, maxBytes: number): string {
    if (byteLength(value) <= maxBytes) {
        return value
    }
    const bytes = new TextEncoder().encode(value)
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes.subarray(0, Math.max(0, maxBytes)))
}

/** 按字节上限截断日志值，并标记已截断 */
export function truncateLogValue(value: unknown, maxBytes = LOG_SAVE_MAX_BYTES): unknown {
    if (value === null || value === undefined) {
        return value
    }
    if (typeof value === 'string') {
        if (byteLength(value) <= maxBytes) {
            return value
        }
        return `${truncateStringByBytes(value, maxBytes)}...（已截断）`
    }
    if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') {
        return value
    }
    let text: string
    try {
        const serialized = JSON.stringify(value)
        if (serialized === undefined) {
            return value
        }
        text = serialized
    } catch {
        return '[Unserializable]'
    }
    if (byteLength(text) <= maxBytes) {
        return value
    }
    return {
        truncated: true,
        preview: truncateStringByBytes(text, maxBytes),
    }
}

/** 先脱敏再按字节上限截断（HookLog data/headers 写入前统一调用） */
export function sanitizeAndTruncateLogValue(value: unknown, maxBytes = LOG_SAVE_MAX_BYTES): unknown {
    return truncateLogValue(redactSensitiveData(value), maxBytes)
}

export interface HookErrorLog {
    message: string
    code?: string | number
    statusCode?: number
    response?: unknown
}

function extractStatusCode(error: unknown): number | undefined {
    if (!error || typeof error !== 'object') {
        return undefined
    }
    const candidate = error as {
        statusCode?: unknown
        status?: unknown
        response?: { status?: unknown, statusCode?: unknown }
        cause?: unknown
    }
    if (typeof candidate.statusCode === 'number') {
        return candidate.statusCode
    }
    if (typeof candidate.status === 'number') {
        return candidate.status
    }
    if (typeof candidate.response?.status === 'number') {
        return candidate.response.status
    }
    if (candidate.cause) {
        return extractStatusCode(candidate.cause)
    }
    return undefined
}

function extractErrorCode(error: unknown): string | number | undefined {
    if (!error || typeof error !== 'object') {
        return undefined
    }
    const candidate = error as { code?: unknown, cause?: unknown }
    if (typeof candidate.code === 'string' || typeof candidate.code === 'number') {
        return candidate.code
    }
    if (candidate.cause) {
        return extractErrorCode(candidate.cause)
    }
    return undefined
}

function extractErrorResponse(error: unknown): unknown {
    if (!error || typeof error !== 'object') {
        return undefined
    }
    const candidate = error as {
        response?: unknown
        data?: unknown
        cause?: unknown
    }
    if (candidate.response && typeof candidate.response === 'object' && 'data' in candidate.response) {
        return (candidate.response as { data?: unknown }).data
    }
    if (candidate.data !== undefined) {
        return candidate.data
    }
    if (candidate.cause) {
        return extractErrorResponse(candidate.cause)
    }
    return undefined
}

/** 构造可安全写入 HookLog / 错误响应的错误摘要（不含请求配置、堆栈和上游未脱敏体） */
export function buildHookErrorLog(error: unknown, maxBytes = LOG_SAVE_MAX_BYTES): HookErrorLog {
    if (isSsrfBlockedError(error)) {
        return {
            message: '目标地址被安全策略拒绝',
            statusCode: 500,
        }
    }
    let message: string
    if (error instanceof Error) {
        message = error.message
    } else if (typeof error === 'string') {
        message = error
    } else {
        message = '未知错误'
    }
    const responseData = extractErrorResponse(error)
    const result: HookErrorLog = {
        message: sanitizeLogText(message, 512) || '未知错误',
    }
    const code = extractErrorCode(error)
    if (code !== undefined) {
        result.code = code
    }
    const statusCode = extractStatusCode(error)
    if (statusCode !== undefined) {
        result.statusCode = statusCode
    }
    if (responseData !== undefined) {
        result.response = sanitizeAndTruncateLogValue(responseData, maxBytes)
    }
    return result
}
