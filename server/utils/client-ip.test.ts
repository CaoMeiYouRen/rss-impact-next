import { afterEach, describe, expect, it } from 'vitest'
import { isTrustedProxy, resolveClientIpFromParts, setClientIpHeader } from './client-ip'

const originalTrustedProxies = process.env.TRUSTED_PROXIES

afterEach(() => {
    if (originalTrustedProxies === undefined) {
        delete process.env.TRUSTED_PROXIES
    } else {
        process.env.TRUSTED_PROXIES = originalTrustedProxies
    }
})

describe('客户端 IP 解析（可信代理）', () => {
    it('未配置可信代理时忽略 X-Forwarded-For，使用直连地址', () => {
        delete process.env.TRUSTED_PROXIES
        expect(resolveClientIpFromParts('198.51.100.10', '203.0.113.9')).toBe('198.51.100.10')
        expect(resolveClientIpFromParts('::ffff:198.51.100.10', '203.0.113.9')).toBe('198.51.100.10')
    })

    it('直连为可信代理时从右向左跳过可信代理并取首个不可信地址', () => {
        process.env.TRUSTED_PROXIES = '192.0.2.1,10.0.0.0/8'
        expect(isTrustedProxy('192.0.2.1')).toBe(true)
        expect(isTrustedProxy('10.1.2.3')).toBe(true)
        expect(isTrustedProxy('198.51.100.10')).toBe(false)
        expect(resolveClientIpFromParts('192.0.2.1', '203.0.113.9, 10.1.2.3')).toBe('203.0.113.9')
        expect(resolveClientIpFromParts('10.2.3.4', '203.0.113.9, 10.1.2.3')).toBe('203.0.113.9')
    })

    it('不可信直连地址伪造可信链不生效', () => {
        process.env.TRUSTED_PROXIES = '192.0.2.1'
        expect(resolveClientIpFromParts('198.51.100.10', '127.0.0.1, 10.0.0.1')).toBe('198.51.100.10')
    })

    it('缺少直连地址返回 unknown', () => {
        expect(resolveClientIpFromParts(undefined, '1.2.3.4')).toBe('unknown')
    })

    it('SSR 内部请求无 socket 地址时沿用已校验的内部可信头，且不信任 XFF/非法值', () => {
        delete process.env.TRUSTED_PROXIES
        const cached = new Headers({ 'x-rss-impact-client-ip': '198.51.100.25', 'x-forwarded-for': '203.0.113.9' })
        const event = {
            node: {
                req: {
                    socket: {},
                    headers: {} as Record<string, string>,
                },
            },
            _headers: cached,
        }
        expect(setClientIpHeader(event as never)).toBe('198.51.100.25')
        expect(event.node.req.headers['x-rss-impact-client-ip']).toBe('198.51.100.25')

        const invalid = {
            node: { req: { socket: {}, headers: { 'x-rss-impact-client-ip': 'not-an-ip', 'x-forwarded-for': '203.0.113.9' } } },
        }
        expect(setClientIpHeader(invalid as never)).toBe('unknown')
    })

    it('写入可信 IP 头时同时更新 node 头与已缓存 event.headers，浏览器伪造同名头被覆盖', () => {
        delete process.env.TRUSTED_PROXIES
        const cached = new Headers({ 'accept-encoding': 'gzip', 'x-rss-impact-client-ip': '203.0.113.50' })
        const event = {
            node: {
                req: {
                    socket: { remoteAddress: '::ffff:198.51.100.10' },
                    headers: {
                        'x-rss-impact-client-ip': '203.0.113.50',
                        'x-forwarded-for': '203.0.113.99',
                        'accept-encoding': 'gzip',
                    },
                },
            },
            _headers: cached,
        }
        expect(setClientIpHeader(event as never)).toBe('198.51.100.10')
        expect(event.node.req.headers['x-rss-impact-client-ip']).toBe('198.51.100.10')
        expect(cached.get('x-rss-impact-client-ip')).toBe('198.51.100.10')
        expect(cached.get('accept-encoding')).toBe('gzip')
    })
})
