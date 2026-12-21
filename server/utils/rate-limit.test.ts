import type { H3Event } from 'h3'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { rateLimit, resetRateLimitStore } from './rate-limit'

const originalTrustedProxies = process.env.TRUSTED_PROXIES

function createEvent(remoteAddress: string, headers: Record<string, string> = {}): H3Event {
    const req = {
        socket: { remoteAddress },
        headers: { ...headers },
    }
    const res = {
        setHeader: vi.fn(),
    }
    return {
        path: '/api/feeds/preview',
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
})
