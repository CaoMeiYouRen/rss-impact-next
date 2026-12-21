import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { assertFetchableUrl, isPrivateHostname, isPrivateIp } from '@/lib/rss/url-guard'

beforeEach(() => {
    delete process.env.ALLOW_PRIVATE_FEED_URLS
})

afterEach(() => {
    delete process.env.ALLOW_PRIVATE_FEED_URLS
})

describe('URL 拉取安全校验', () => {
    it('识别常见内网/环回/链路本地 IP', () => {
        for (const ip of ['127.0.0.1', '10.0.0.1', '172.16.0.1', '192.168.1.1', '169.254.169.254', '::1', '::ffff:127.0.0.1', '::ffff:7f00:1', '::ffff:a00:1', '::ffff:a9fe:a9fe', '::ffff:c0a8:101', 'fc00::1', 'fe80::1']) {
            expect(isPrivateIp(ip), ip).toBe(true)
        }
        for (const ip of ['8.8.8.8', '1.1.1.1', '2606:4700:4700::1111']) {
            expect(isPrivateIp(ip), ip).toBe(false)
        }
        expect(isPrivateHostname('localhost')).toBe(true)
        expect(isPrivateHostname('foo.localhost')).toBe(true)
        expect(isPrivateHostname('example.com')).toBe(false)
    })

    it('默认拒绝非 http(s) 与内网 URL，显式开关可放行本地测试源', async () => {
        await expect(assertFetchableUrl('ftp://example.com/feed')).rejects.toThrow('仅支持 http/https')
        await expect(assertFetchableUrl('file:///etc/passwd')).rejects.toThrow('仅支持 http/https')
        await expect(assertFetchableUrl('http://127.0.0.1:8080/feed.xml')).rejects.toThrow('禁止访问本地或内网地址')
        await expect(assertFetchableUrl('http://localhost/feed.xml')).rejects.toThrow('禁止访问本地或内网地址')
        await expect(assertFetchableUrl('https://[::1]/feed.xml')).rejects.toThrow('禁止访问本地或内网地址')
        for (const ipv6Url of ['http://[::ffff:127.0.0.1]/feed.xml', 'http://[::ffff:10.0.0.1]/', 'http://[::ffff:169.254.169.254]/', 'http://[::ffff:192.168.1.1]/']) {
            await expect(assertFetchableUrl(ipv6Url), ipv6Url).rejects.toThrow('禁止访问本地或内网地址')
        }

        process.env.ALLOW_PRIVATE_FEED_URLS = 'true'
        await expect(assertFetchableUrl('http://127.0.0.1:8080/feed.xml')).resolves.toBeUndefined()
    })
})
