import { describe, expect, it } from 'vitest'
import { getAuthErrorKey, getOAuthErrorKey, normalizeAuthError } from '@/lib/auth-errors'
import { isAdminRole } from '@/utils/shared/roles'

describe('auth error mapping', () => {
    it('归一化 different error shapes', () => {
        expect(normalizeAuthError({ status: 401, code: 'INVALID_EMAIL_OR_PASSWORD', message: 'bad' })).toEqual({
            status: 401,
            code: 'INVALID_EMAIL_OR_PASSWORD',
            message: 'bad',
        })
        expect(normalizeAuthError({ statusCode: 422, response: { status: 500 } })).toEqual({
            status: 422,
            code: undefined,
            message: undefined,
        })
        expect(normalizeAuthError('network failed')).toEqual({ message: 'network failed' })
        expect(normalizeAuthError(null)).toEqual({ message: undefined })
    })

    it('把认证错误映射为 i18n key，不透传原始消息', () => {
        expect(getAuthErrorKey(null)).toBe('auth.errors.generic')
        expect(getAuthErrorKey({ code: 'INVALID_EMAIL_OR_PASSWORD' })).toBe('auth.errors.invalidCredentials')
        expect(getAuthErrorKey({ code: 'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL' })).toBe('auth.errors.emailExists')
        expect(getAuthErrorKey({ code: 'PASSWORD_TOO_SHORT' })).toBe('auth.validation.passwordTooShort')
        expect(getAuthErrorKey({ status: 401 })).toBe('auth.errors.invalidCredentials')
        expect(getAuthErrorKey({ status: 429 })).toBe('auth.errors.rateLimited')
        expect(getAuthErrorKey({ status: 422, message: 'User already exists' })).toBe('auth.errors.emailExists')
        expect(getAuthErrorKey({ status: 400, message: 'invalid payload' })).toBe('auth.errors.invalidInput')
        expect(getAuthErrorKey({ message: 'Failed to fetch' })).toBe('errors.network')
        expect(getAuthErrorKey({ status: 500, message: 'internal detail' })).toBe('auth.errors.generic')
        expect(getAuthErrorKey({ code: 'PROVIDER_NOT_FOUND' })).toBe('auth.errors.oauthUnavailable')
        expect(getAuthErrorKey({ code: 'OAUTH_LINK_ERROR' })).toBe('auth.errors.oauthAccountNotLinked')
        expect(getAuthErrorKey({ code: 'EMAIL_NOT_VERIFIED' })).toBe('auth.errors.oauthEmailNotVerified')
    })

    it('把 OAuth 回调 error 参数映射为 i18n key', () => {
        expect(getOAuthErrorKey('account_not_linked')).toBe('auth.errors.oauthAccountNotLinked')
        expect(getOAuthErrorKey('unable_to_link_account')).toBe('auth.errors.oauthAccountNotLinked')
        expect(getOAuthErrorKey('account_already_linked_to_different_user')).toBe('auth.errors.oauthAccountNotLinked')
        expect(getOAuthErrorKey('email_does_not_match')).toBe('auth.errors.oauthAccountNotLinked')
        expect(getOAuthErrorKey('email_not_verified')).toBe('auth.errors.oauthEmailNotVerified')
        expect(getOAuthErrorKey('oauth_provider_not_found')).toBe('auth.errors.oauthUnavailable')
        expect(getOAuthErrorKey('signup_disabled')).toBe('auth.errors.oauthSignUpDisabled')
        expect(getOAuthErrorKey('state_not_found')).toBe('auth.errors.oauthFailed')
        expect(getOAuthErrorKey('')).toBe('auth.errors.oauthFailed')
        expect(getOAuthErrorKey(undefined)).toBe('auth.errors.oauthFailed')
    })
})

describe('isAdminRole', () => {
    it('仅精确匹配 admin，不误判包含 admin 的其他角色', () => {
        expect(isAdminRole('admin')).toBe(true)
        expect(isAdminRole('user')).toBe(false)
        expect(isAdminRole('not-admin')).toBe(false)
        expect(isAdminRole('superadmin')).toBe(false)
        expect(isAdminRole(null)).toBe(false)
        expect(isAdminRole(undefined)).toBe(false)
    })
})
