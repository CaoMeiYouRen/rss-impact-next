import { describe, expect, it } from 'vitest'
import {
    LOG_SAVE_MAX_BYTES,
    REDACTED_VALUE,
    buildHookErrorLog,
    isSensitiveKey,
    redactSensitiveData,
    sanitizeAndTruncateLogValue,
    truncateLogValue,
} from './hook-log-sanitize'
import { SsrfBlockedError } from '@/lib/outbound/url-guard'

describe('敏感 key 识别', () => {
    it.each([
        'Authorization',
        'proxy-authorization',
        'Cookie',
        'set-cookie',
        'x-api-key',
        'apiKey',
        'api_key',
        'accessToken',
        'refresh_token',
        'WPUSH_TOKEN',
        'password',
        'EMAIL_PASS',
        'remoteForwardKey',
        'AUTH_FORWARD_KEY',
        'QMSG_KEY',
        'I_GOT_KEY',
        'SERVER_CHAN_TURBO_SENDKEY',
        'client_secret',
        'DISCORD_WEBHOOK',
        'NTFY_AUTH',
        'x-auth',
        'EMAIL_AUTH_PASS',
        'WEBHOOK_URL',
    ])('识别敏感 key：%s', (key) => {
        expect(isSensitiveKey(key), key).toBe(true)
    })

    it.each(['title', 'url', 'method', 'maxTokens', 'maxLength', 'email_host', 'content', 'name', 'author'])('不误伤普通 key：%s', (key) => {
        expect(isSensitiveKey(key), key).toBe(false)
    })
})

describe('redactSensitiveData', () => {
    it('递归脱敏 headers/body/数组中的敏感字段，不修改原对象', () => {
        const input = {
            headers: {
                Authorization: 'Bearer secret-token',
                Cookie: 'session=abc',
                'Set-Cookie': ['sid=1'],
                'X-Api-Key': 'key-123',
                'X-Auth': 'auth-value',
                'X-Custom': 'visible',
            },
            body: {
                user: 'alice',
                password: 'p@ss',
                nested: [{ token: 'nested-token', name: 'ok' }],
                maxTokens: 2048,
            },
        }
        const result = redactSensitiveData(input) as typeof input
        expect(result.headers.Authorization).toBe(REDACTED_VALUE)
        expect(result.headers.Cookie).toBe(REDACTED_VALUE)
        expect(result.headers['Set-Cookie']).toBe(REDACTED_VALUE)
        expect(result.headers['X-Api-Key']).toBe(REDACTED_VALUE)
        expect(result.headers['X-Auth']).toBe(REDACTED_VALUE)
        expect(result.headers['X-Custom']).toBe('visible')
        expect(result.body.password).toBe(REDACTED_VALUE)
        expect(result.body.nested[0]!.token).toBe(REDACTED_VALUE)
        expect(result.body.nested[0]!.name).toBe('ok')
        expect(result.body.maxTokens).toBe(2048)
        // 原对象保持不变
        expect(input.headers.Authorization).toBe('Bearer secret-token')
        expect(input.body.password).toBe('p@ss')
    })

    it('处理循环引用与 Error 对象', () => {
        const cyclic: Record<string, unknown> = { token: 'x' }
        cyclic.self = cyclic
        expect(redactSensitiveData(cyclic)).toEqual({ token: REDACTED_VALUE, self: '[Circular]' })
        const err = new Error('失败')
        err.name = 'CustomError'
        const result = redactSensitiveData({ error: err }) as { error: Record<string, unknown> }
        expect(result.error.name).toBe('CustomError')
        expect(result.error.message).toBe('失败')
    })
})

describe('truncateLogValue / sanitizeAndTruncateLogValue', () => {
    it('字符串超限截断并标记', () => {
        const text = 'a'.repeat(LOG_SAVE_MAX_BYTES + 100)
        const truncated = truncateLogValue(text) as string
        expect(truncated.endsWith('...（已截断）')).toBe(true)
        expect(Buffer.byteLength(truncated, 'utf8')).toBeLessThan(text.length + 100)
    })

    it('对象超限返回 truncated 标记与 preview', () => {
        const value = { text: 'x'.repeat(LOG_SAVE_MAX_BYTES + 100), token: 'secret' }
        const result = truncateLogValue(value) as { truncated: boolean, preview: string }
        expect(result.truncated).toBe(true)
        expect(result.preview.length).toBeGreaterThan(0)
        expect(Buffer.byteLength(result.preview, 'utf8')).toBeLessThanOrEqual(LOG_SAVE_MAX_BYTES)
    })

    it('未超限值与 null/undefined 原样返回', () => {
        expect(truncateLogValue(null)).toBeNull()
        expect(truncateLogValue(undefined)).toBeUndefined()
        expect(truncateLogValue('ok')).toBe('ok')
        expect(truncateLogValue({ a: 1 })).toEqual({ a: 1 })
    })

    it('先脱敏再截断，超限对象预览中不含明文密钥', () => {
        const value = {
            token: 'super-secret-token',
            content: 'x'.repeat(LOG_SAVE_MAX_BYTES + 50),
        }
        const result = sanitizeAndTruncateLogValue(value) as { truncated: boolean, preview: string }
        expect(result.truncated).toBe(true)
        expect(result.preview).not.toContain('super-secret-token')
    })
})

describe('buildHookErrorLog', () => {
    it('SSRF 拒绝只返回通用摘要', () => {
        const result = buildHookErrorLog(new SsrfBlockedError('禁止访问内网地址：10.0.0.1', '10.0.0.1'))
        expect(result).toEqual({ message: '目标地址被安全策略拒绝', statusCode: 500 })
    })

    it('只保留脱敏后的 message/code/statusCode/response，不包含堆栈与配置', () => {
        const error = Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:3000'), {
            code: 'ECONNREFUSED',
            config: { headers: { Authorization: 'Bearer should-not-leak' } },
            response: {
                status: 502,
                statusText: 'Bad Gateway',
                headers: { 'set-cookie': 'sid=secret' },
                data: { token: 'secret-token', message: 'bad', nested: { password: 'p' } },
            },
        })
        error.stack = 'Error: stack /root/projects/secret.ts'
        const result = buildHookErrorLog(error)
        expect(result.statusCode).toBe(502)
        expect(result.code).toBe('ECONNREFUSED')
        expect(result.message).not.toContain('127.0.0.1')
        expect(result.message).not.toContain('stack')
        expect(JSON.stringify(result)).not.toContain('secret-token')
        expect(JSON.stringify(result)).not.toContain('Bearer should-not-leak')
        expect(result.response).toEqual({
            token: REDACTED_VALUE,
            message: 'bad',
            nested: { password: REDACTED_VALUE },
        })
    })

    it('非 Error 输入也能生成摘要', () => {
        expect(buildHookErrorLog('boom').message).toBe('boom')
        expect(buildHookErrorLog('').message).toBe('未知错误')
    })
})
