import type { H3Event } from 'h3'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { endpointKeyGenerator, rateLimit, resetRateLimitStore } from './rate-limit'

const originalTrustedProxies = process.env.TRUSTED_PROXIES

function createEvent(remoteAddress: string, headers: Record<string, string> = {}, path = '/api/feeds/preview'): H3Event {
    const req = {
        socket: { remoteAddress },
        headers: { ...headers },
    }
    const res = {
        setHeader: vi.fn(),
    }
    return {
        path,
        method: 'POST',
        context: {},
        node: { req, res },
    } as unknown as H3Event
}

afterEach(() => {
    resetRateLimitStore()
    if (originalTrustedProxies === undefined) {
        delete process.env.TRUSTED_PROXIES
    } else {
        process.env.TRUSTED_PROXIES = originalTrustedProxies
    }
})

describe('速率限制（可信客户端 IP）', () => {
    it('伪造不同 X-Forwarded-For 不能绕过同一真实 IP 的限制', () => {
        delete process.env.TRUSTED_PROXIES
        const limiter = rateLimit({ windowMs: 60_000, maxRequests: 3 })
        for (let index = 0; index < 3; index++) {
            limiter(createEvent('198.51.100.10', { 'x-forwarded-for': `203.0.113.${index + 1}` }))
        }
        expect(() => limiter(createEvent('198.51.100.10', { 'x-forwarded-for': '203.0.113.99' })))
            .toThrow(/请求过于频繁/)
    })

    it('未知 /api/auth/* 路径归一为同一限流桶，已知认证路径仍独立计数', () => {
        const unknownKey1 = endpointKeyGenerator(createEvent('198.51.100.20', {}, '/api/auth/random-1'))
        const unknownKey2 = endpointKeyGenerator(createEvent('198.51.100.20', {}, '/api/auth/random-2?x=1'))
        expect(unknownKey1).toBe('198.51.100.20:/api/auth/*')
        expect(unknownKey2).toBe(unknownKey1)
        // 已知前缀 + 随机后缀/额外路径段也不能生成独立桶
        for (const path of [
            '/api/auth/sign-in/random-xyz',
            '/api/auth/sign-out/foo',
            '/api/auth/callback/random-1/extra',
            '/api/auth/change-password/extra',
        ]) {
            expect(endpointKeyGenerator(createEvent('198.51.100.20', {}, path)), path).toBe('198.51.100.20:/api/auth/*')
        }

        const signInKey = endpointKeyGenerator(createEvent('198.51.100.20', {}, '/api/auth/sign-in/email'))
        const signUpKey = endpointKeyGenerator(createEvent('198.51.100.20', {}, '/api/auth/sign-up/email'))
        expect(signInKey).toBe('198.51.100.20:/api/auth/sign-in/email')
        expect(signUpKey).toBe('198.51.100.20:/api/auth/sign-up/email')
        expect(signInKey).not.toBe(signUpKey)

        const limiter = rateLimit({ windowMs: 60_000, maxRequests: 1, keyGenerator: endpointKeyGenerator })
        limiter(createEvent('198.51.100.20', {}, '/api/auth/random-1'))
        expect(() => limiter(createEvent('198.51.100.20', {}, '/api/auth/random-2'))).toThrow(/请求过于频繁/)
    })
})
