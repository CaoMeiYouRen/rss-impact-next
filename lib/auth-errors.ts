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
    if (code === 'PROVIDER_NOT_FOUND') {
        return 'auth.errors.oauthUnavailable'
    }
    if (code === 'OAUTH_LINK_ERROR' || code === 'ACCOUNT_NOT_LINKED' || code === 'ACCOUNT_ALREADY_LINKED_TO_DIFFERENT_USER') {
        return 'auth.errors.oauthAccountNotLinked'
    }
    if (code === 'EMAIL_NOT_VERIFIED') {
        return 'auth.errors.oauthEmailNotVerified'
    }
    if (code === 'OAUTH_ERROR' || code === 'OAUTH_FAILED') {
        return 'auth.errors.oauthFailed'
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

/**
 * 将 OAuth 回调重定向的 error 查询参数映射为 i18n key。
 * 回调错误码来自 Better-Auth OAuth callback（snake_case URL 安全字符串）。
 */
export function getOAuthErrorKey(code: string | null | undefined): string {
    const normalized = code?.trim().toLowerCase()
    if (!normalized) {
        return 'auth.errors.oauthFailed'
    }
    if (['account_not_linked', 'unable_to_link_account', 'account_already_linked_to_different_user', 'email_does_not_match'].includes(normalized)) {
        return 'auth.errors.oauthAccountNotLinked'
    }
    if (normalized === 'email_not_verified') {
        return 'auth.errors.oauthEmailNotVerified'
    }
    if (normalized === 'oauth_provider_not_found') {
        return 'auth.errors.oauthUnavailable'
    }
    if (normalized === 'signup_disabled') {
        return 'auth.errors.oauthSignUpDisabled'
    }
    return 'auth.errors.oauthFailed'
}
