import { beforeEach, describe, expect, it, vi } from 'vitest'

const { lookupMock } = vi.hoisted(() => ({
    lookupMock: vi.fn(),
}))

vi.mock('node:dns/promises', () => ({
    lookup: lookupMock,
}))

import { resolveFetchableUrl } from './url-guard'

beforeEach(() => {
    lookupMock.mockReset()
    delete process.env.ALLOW_PRIVATE_FEED_URLS
    delete process.env.ALLOW_PRIVATE_FEED_URLS_ALLOW_PRODUCTION
})

describe('URL 解析固定连接 IP（DNS rebinding 防护）', () => {
    it('公网域名只解析一次并返回固定 IP，连接层使用该 IP 而非再次解析', async () => {
        lookupMock.mockResolvedValue([
            { address: '93.184.216.34', family: 4 },
            { address: '2606:2800:220:1:248:1893:25c8:1946', family: 6 },
        ])
        const target = await resolveFetchableUrl('https://example.com/feed.xml')
        expect(target.address).toBe('93.184.216.34')
        expect(target.family).toBe(4)
        expect(lookupMock).toHaveBeenCalledTimes(1)
    })

    it('解析结果混入内网地址时拒绝（防 DNS rebinding）', async () => {
        lookupMock.mockResolvedValue([
            { address: '93.184.216.34', family: 4 },
            { address: '127.0.0.1', family: 4 },
        ])
        await expect(resolveFetchableUrl('https://rebind.example.com/feed.xml')).rejects.toThrow('禁止访问本地或内网地址')
    })

    it('解析结果为元数据地址时即使放行私网也拒绝', async () => {
        process.env.ALLOW_PRIVATE_FEED_URLS = 'true'
        lookupMock.mockResolvedValue([{ address: '169.254.169.254', family: 4 }])
        await expect(resolveFetchableUrl('https://rebind.example.com/latest/meta-data')).rejects.toThrow('禁止访问本地或内网地址')
    })
})
