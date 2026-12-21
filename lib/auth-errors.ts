/**
 * Better-Auth 客户端错误归一化与 i18n key 映射。
 *
 * 页面只展示映射后的本地化文案，不直接透传服务端错误消息，避免泄露内部细节。
 */

export interface AuthErrorInfo {
    code?: string
    status?: number
    message?: string
}

interface ErrorLike {
    code?: unknown
    status?: unknown
    statusCode?: unknown
    message?: unknown
    response?: { status?: unknown }
}

function isRecord(value: unknown): value is ErrorLike {
    return typeof value === 'object' && value !== null
}

/** 从 better-fetch / BetterFetchError / Error 中提取稳定的错误字段 */
export function normalizeAuthError(input: unknown): AuthErrorInfo {
    if (!isRecord(input)) {
        return { message: typeof input === 'string' ? input : undefined }
    }
    const statusRaw = input.status ?? input.statusCode ?? input.response?.status
    const status = typeof statusRaw === 'number' ? statusRaw : undefined
    return {
        code: typeof input.code === 'string' ? input.code : undefined,
        status,
        message: typeof input.message === 'string' ? input.message : undefined,
    }
}

/**
 * 将认证错误映射为 i18n key（调用方用 `t()` 翻译）。
 * 优先级：稳定错误码 > HTTP 状态码 > 关键词兜底 > 通用错误。
 */
export function getAuthErrorKey(error: AuthErrorInfo | null | undefined): string {
    if (!error) {
        return 'auth.errors.generic'
    }

    const code = error.code?.toUpperCase()
    if (code === 'INVALID_EMAIL_OR_PASSWORD' || code === 'INVALID_PASSWORD') {
        return 'auth.errors.invalidCredentials'
    }
    if (code === 'USER_ALREADY_EXISTS' || code === 'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL') {
        return 'auth.errors.emailExists'
    }
    if (code === 'PASSWORD_TOO_SHORT') {
        return 'auth.validation.passwordTooShort'
    }
    if (code === 'PASSWORD_TOO_LONG') {
        return 'auth.validation.passwordTooLong'
    }
    if (code === 'INVALID_EMAIL') {
        return 'auth.validation.emailInvalid'
    }
    if (code === 'EMAIL_PASSWORD_SIGN_UP_DISABLED' || code === 'EMAIL_PASSWORD_DISABLED') {
        return 'auth.errors.invalidInput'
    }

    if (error.status === 401 || error.status === 403) {
        return 'auth.errors.invalidCredentials'
    }
    if (error.status === 429) {
        return 'auth.errors.rateLimited'
    }
    if (error.status === 400 || error.status === 422) {
        const message = error.message?.toLowerCase() ?? ''
        if (message.includes('already exists') || message.includes('already registered')) {
            return 'auth.errors.emailExists'
        }
        return 'auth.errors.invalidInput'
    }

    const message = error.message?.toLowerCase() ?? ''
    if (message.includes('already exists') || message.includes('already registered')) {
        return 'auth.errors.emailExists'
    }
    if (message.includes('invalid email or password') || message.includes('invalid password')) {
        return 'auth.errors.invalidCredentials'
    }
    if (message.includes('failed to fetch') || message.includes('network')) {
        return 'errors.network'
    }

    return 'auth.errors.generic'
}
