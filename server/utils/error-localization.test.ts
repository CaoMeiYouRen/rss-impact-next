import { describe, expect, it } from 'vitest'
import {
    getValidationErrorMessage,
    localizeApiErrorMessage,
    localizeValidationMessage,
    resolveApiErrorLocale,
} from './error-localization'

describe('API 错误消息本地化', () => {
    it('解析 Accept-Language 权重并回退默认中文', () => {
        expect(resolveApiErrorLocale(undefined)).toBe('zh-CN')
        expect(resolveApiErrorLocale('')).toBe('zh-CN')
        expect(resolveApiErrorLocale('en-US,en;q=0.9')).toBe('en-US')
        expect(resolveApiErrorLocale('fr-FR, fr;q=0.8, en;q=0.5')).toBe('en-US')
        expect(resolveApiErrorLocale('zh-CN,zh;q=0.9,en;q=0.8')).toBe('zh-CN')
        expect(resolveApiErrorLocale('fr-FR, de;q=0.5')).toBe('zh-CN')
        expect(resolveApiErrorLocale('en;q=0, zh;q=0.5')).toBe('zh-CN')
        expect(resolveApiErrorLocale('en;q=0.5, zh;q=0.9')).toBe('zh-CN')
    })

    it('中文环境保持原消息/状态默认文案兼容', () => {
        expect(localizeApiErrorMessage('分类不存在', 404, 'zh-CN')).toBe('分类不存在')
        for (const status of [400, 401, 403, 404, 409, 413, 429, 500]) {
            expect(localizeApiErrorMessage(undefined, status, 'zh-CN').length).toBeGreaterThan(0)
        }
        expect(getValidationErrorMessage('zh-CN')).toBe('参数验证失败')
        expect(localizeValidationMessage('必填字段', 'custom', 'zh-CN')).toBe('必填字段')
    })

    it('英文环境覆盖各状态默认文案与常见动态错误', () => {
        expect(localizeApiErrorMessage(undefined, 400, 'en-US')).toBe('Invalid request parameters')
        expect(localizeApiErrorMessage(undefined, 401, 'en-US')).toContain('Unauthorized')
        expect(localizeApiErrorMessage(undefined, 403, 'en-US')).toContain('permission')
        expect(localizeApiErrorMessage(undefined, 404, 'en-US')).toBe('Resource not found')
        expect(localizeApiErrorMessage(undefined, 409, 'en-US')).toBe('Resource already exists')
        expect(localizeApiErrorMessage(undefined, 413, 'en-US')).toBe('Request payload too large')
        expect(localizeApiErrorMessage(undefined, 429, 'en-US')).toContain('Too many requests')
        expect(localizeApiErrorMessage(undefined, 500, 'en-US')).toBe('Internal server error')

        expect(localizeApiErrorMessage('未认证，请先登录', 401, 'en-US')).toContain('Unauthorized')
        expect(localizeApiErrorMessage('分类不存在', 404, 'en-US')).toBe('Category not found')
        expect(localizeApiErrorMessage('同名分类已存在', 409, 'en-US')).toBe('A category with this name already exists')
        expect(localizeApiErrorMessage('订阅源数量超过上限（最多 20 个）', 400, 'en-US')).toBe('Feed limit exceeded (maximum 20 feeds)')
        expect(localizeApiErrorMessage('未知中文错误', 409, 'en-US')).toBe('Resource already exists')
        expect(localizeApiErrorMessage('未登记错误', 500, 'en-US')).toBe('Internal server error')
        expect(getValidationErrorMessage('en-US')).toBe('Validation failed')
        expect(localizeValidationMessage('参数验证失败', 'custom', 'en-US')).toBe('Validation failed')
        expect(localizeValidationMessage('URL 过长', 'too_big', 'en-US')).toBe('URL is too long')
        expect(localizeValidationMessage('太长', 'too_big', 'en-US')).toBe('Value is too large')
        expect(localizeValidationMessage('未知中文校验', 'custom', 'en-US')).toBe('Invalid value')
    })
})
