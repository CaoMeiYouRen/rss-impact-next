import { beforeEach, describe, expect, it, vi } from 'vitest'

const { lookupMock } = vi.hoisted(() => ({
    lookupMock: vi.fn(),
}))

vi.mock('node:dns/promises', () => ({
    lookup: lookupMock,
}))

import {
    assertSafeHostname,
    assertSafeUrl,
    resolveOutboundTarget,
    SsrfBlockedError,
} from './url-guard'

beforeEach(() => {
    lookupMock.mockReset()
    delete process.env.SSRF_GUARD_ENABLED
    delete process.env.SSRF_ALLOW_PRIVATE_NETWORK
    delete process.env.SSRF_ALLOWED_CIDRS
    delete process.env.SSRF_BLOCKED_CIDRS
})

describe('DNS 解析校验（防 DNS rebinding）', () => {
    it('公网域名解析一次并返回固定 IP', async () => {
        lookupMock.mockResolvedValue([
            { address: '93.184.216.34', family: 4 },
            { address: '2606:2800:220:1:248:1893:25c8:1946', family: 6 },
        ])
        const target = await resolveOutboundTarget('https://example.com/hook')
        expect(target.address).toBe('93.184.216.34')
        expect(target.family).toBe(4)
        expect(lookupMock).toHaveBeenCalledTimes(1)
    })

    it('解析结果混入内网地址时拒绝', async () => {
        lookupMock.mockResolvedValue([
            { address: '93.184.216.34', family: 4 },
            { address: '127.0.0.1', family: 4 },
        ])
        await expect(resolveOutboundTarget('https://rebind.example.com/hook')).rejects.toBeInstanceOf(SsrfBlockedError)
        await expect(assertSafeUrl('https://rebind.example.com/hook', { resolve: true })).rejects.toBeInstanceOf(SsrfBlockedError)
    })

    it('解析到元数据地址时即使放行私网也拒绝', async () => {
        process.env.SSRF_ALLOW_PRIVATE_NETWORK = 'true'
        lookupMock.mockResolvedValue([{ address: '169.254.169.254', family: 4 }])
        await expect(resolveOutboundTarget('https://rebind.example.com/latest/meta-data')).rejects.toBeInstanceOf(SsrfBlockedError)
    })

    it('DNS 解析失败或空结果时拒绝', async () => {
        lookupMock.mockRejectedValue(new Error('ENOTFOUND'))
        await expect(resolveOutboundTarget('https://missing.example.com/hook')).rejects.toBeInstanceOf(SsrfBlockedError)
        await expect(assertSafeHostname('missing.example.com')).rejects.toBeInstanceOf(SsrfBlockedError)
        lookupMock.mockResolvedValue([])
        await expect(resolveOutboundTarget('https://empty.example.com/hook')).rejects.toBeInstanceOf(SsrfBlockedError)
    })

    it('allowPrivate 放行解析到私网的域名，allowlist 可覆盖', async () => {
        lookupMock.mockResolvedValue([{ address: '10.0.0.5', family: 4 }])
        await expect(resolveOutboundTarget('https://internal.example.com/')).rejects.toBeInstanceOf(SsrfBlockedError)
        process.env.SSRF_ALLOW_PRIVATE_NETWORK = 'true'
        const target = await resolveOutboundTarget('https://internal.example.com/')
        expect(target.address).toBe('10.0.0.5')
        delete process.env.SSRF_ALLOW_PRIVATE_NETWORK
        process.env.SSRF_ALLOWED_CIDRS = '10.0.0.0/8'
        const allowed = await resolveOutboundTarget('https://internal.example.com/')
        expect(allowed.address).toBe('10.0.0.5')
    })

    it('SSRF_GUARD_ENABLED=false 时仍解析固定 IP 但不拦截私网', async () => {
        process.env.SSRF_GUARD_ENABLED = 'false'
        lookupMock.mockResolvedValue([{ address: '127.0.0.1', family: 4 }])
        const target = await resolveOutboundTarget('http://local.example.com:8080/')
        expect(target.address).toBe('127.0.0.1')
        expect(target.port).toBe(8080)
    })
})
