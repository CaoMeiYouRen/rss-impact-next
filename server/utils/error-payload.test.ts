import { describe, expect, it } from 'vitest'
import { resolveApiErrorPayload } from './error-payload'
import { errorResponse } from './api-response'
import { AppError, Errors } from './errors'

interface HttpErrorLike extends Error {
    statusCode: number
    statusMessage?: string
    data?: unknown
}

/** 模拟 h3 createError 产出的错误对象（保留 statusCode/message/data 形态） */
function makeHttpError(input: { statusCode: number, message: string, data?: unknown, statusMessage?: string }): HttpErrorLike {
    return Object.assign(new Error(input.message), input)
}

describe('API 全局错误载荷解析', () => {
    it('未知 500 在中文/英文下都只返回通用文案，不回显内部消息与 data', () => {
        const internal = makeHttpError({
            statusCode: 500,
            message: 'SQLITE_ERROR: no such table: users INTERNAL_MARKER',
            data: { secret: 'INTERNAL_MARKER', query: 'select * from user' },
        })
        for (const locale of ['zh-CN', 'en-US'] as const) {
            const payload = resolveApiErrorPayload(internal, locale)
            expect(payload.statusCode).toBe(500)
            expect(payload.code).toBe(500)
            expect(payload.message).toBe(locale === 'zh-CN' ? '服务内部错误' : 'Internal server error')
            expect(payload.data).toBeUndefined()
            expect(payload.rawMessage).toContain('INTERNAL_MARKER')
            expect(JSON.stringify({ message: payload.message, data: payload.data })).not.toContain('INTERNAL_MARKER')
        }
    })

    it('普通未知异常（无 statusCode）按 500 处理且不泄露消息', () => {
        const payload = resolveApiErrorPayload(new Error('ENOENT: /secret/path/db.sqlite'), 'zh-CN')
        expect(payload.statusCode).toBe(500)
        expect(payload.message).toBe('服务内部错误')
        expect(payload.data).toBeUndefined()
    })

    it('已登记的 createError 文案可按 Accept-Language 本地化', () => {
        const originError = makeHttpError({ statusCode: 403, statusMessage: 'Forbidden', message: '跨站请求被拒绝' })
        expect(resolveApiErrorPayload(originError, 'zh-CN').message).toBe('跨站请求被拒绝')
        expect(resolveApiErrorPayload(originError, 'en-US').message).toBe('Cross-site request rejected')

        const healthError = makeHttpError({ statusCode: 503, message: 'Service Unavailable - Health check not configured' })
        expect(resolveApiErrorPayload(healthError, 'zh-CN').message).toBe('服务暂不可用（健康检查未配置）')
        expect(resolveApiErrorPayload(healthError, 'en-US').message).toBe('Service Unavailable - Health check not configured')
    })

    it('未登记 createError 文案回退状态码通用文案', () => {
        const unknown = makeHttpError({ statusCode: 403, message: '内部细节 INTERNAL_MARKER' })
        for (const locale of ['zh-CN', 'en-US'] as const) {
            const payload = resolveApiErrorPayload(unknown, locale)
            expect(payload.message).toBe(locale === 'zh-CN' ? '无权限访问此资源' : 'You do not have permission to access this resource.')
            expect(JSON.stringify({ message: payload.message, data: payload.data })).not.toContain('INTERNAL_MARKER')
        }
    })

    it('校验错误 envelope 仅保留 field/message 并本地化', () => {
        const validationError = makeHttpError({
            statusCode: 400,
            message: '参数验证失败',
            data: {
                ...errorResponse(400, '参数验证失败', {
                    errors: [{ field: 'url', message: '仅支持不含凭据的 http/https URL' }],
                    extra: 'INTERNAL_MARKER',
                }),
                secret: 'INTERNAL_MARKER',
            },
        })
        const english = resolveApiErrorPayload(validationError, 'en-US')
        expect(english.message).toBe('Validation failed')
        expect(english.data).toEqual({
            errors: [{ field: 'url', message: 'Only credential-free http/https URLs are supported' }],
        })
        expect(JSON.stringify({ message: english.message, data: english.data })).not.toContain('INTERNAL_MARKER')

        const chinese = resolveApiErrorPayload(validationError, 'zh-CN')
        expect(chinese.message).toBe('参数验证失败')
        expect(chinese.data).toEqual({
            errors: [{ field: 'url', message: '仅支持不含凭据的 http/https URL' }],
        })
    })

    it('AppError 消息本地化，5xx 不返回 data', () => {
        expect(resolveApiErrorPayload(Errors.notFound('订阅源'), 'en-US').message).toBe('Feed not found')
        expect(resolveApiErrorPayload(Errors.notFound('订阅源'), 'zh-CN').message).toBe('订阅源不存在')

        const internal = new AppError(500, '服务内部错误', 500, { secret: 'INTERNAL_MARKER' })
        const payload = resolveApiErrorPayload(internal, 'en-US')
        expect(payload.message).toBe('Internal server error')
        expect(payload.data).toBeUndefined()
    })
})
