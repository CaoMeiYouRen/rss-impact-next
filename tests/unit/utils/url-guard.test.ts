import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { assertFetchableUrl, assertFetchableProxyUrl, isMetadataIp, isPrivateHostname, isPrivateIp, resolveFetchableUrl, resolveProxyUrl } from '@/lib/rss/url-guard'

const ENV_KEYS = ['ALLOW_PRIVATE_FEED_URLS', 'ALLOW_PRIVATE_FEED_URLS_ALLOW_PRODUCTION'] as const
let originalNodeEnv: string | undefined

beforeEach(() => {
    originalNodeEnv = process.env.NODE_ENV
    for (const key of ENV_KEYS) {
        delete process.env[key]
    }
})

afterEach(() => {
    for (const key of ENV_KEYS) {
        delete process.env[key]
    }
    if (originalNodeEnv === undefined) {
        delete process.env.NODE_ENV
    } else {
        process.env.NODE_ENV = originalNodeEnv
    }
})

describe('URL 拉取安全校验', () => {
    it('识别常见及特殊 IPv6 内网/环回/链路本地/元数据地址', () => {
        for (const ip of [
            '127.0.0.1',
            '10.0.0.1',
            '172.16.0.1',
            '192.168.1.1',
            '169.254.169.254',
            '::1',
            '::127.0.0.1',
            '::7f00:1',
            '::ffff:127.0.0.1',
            '::ffff:7f00:1',
            '::ffff:0:7f00:1',
            '::ffff:a00:1',
            '::ffff:a9fe:a9fe',
            '::ffff:c0a8:101',
            '64:ff9b::a9fe:a9fe',
            '2002:a9fe:a9fe::',
            'ff02::1',
            '2001:10::1',
            '2001:20::1',
            'fc00::1',
            'fe80::1',
        ]) {
            expect(isPrivateIp(ip), ip).toBe(true)
        }
        for (const ip of ['8.8.8.8', '1.1.1.1', '2606:4700:4700::1111', '::ffff:808:808']) {
            expect(isPrivateIp(ip), ip).toBe(false)
        }
        expect(isPrivateHostname('localhost')).toBe(true)
        expect(isPrivateHostname('foo.localhost')).toBe(true)
        expect(isPrivateHostname('metadata.google.internal')).toBe(true)
        expect(isPrivateHostname('example.com')).toBe(false)
        for (const ip of ['169.254.169.254', '::ffff:a9fe:a9fe', '::ffff:0:a9fe:a9fe', '64:ff9b::a9fe:a9fe', '::a9fe:a9fe', 'fd00:ec2::254']) {
            expect(isMetadataIp(ip), ip).toBe(true)
        }
        expect(isMetadataIp('2606:4700:4700::1111')).toBe(false)
    })

    it('默认拒绝非 http(s)、凭据 URL 与内网/特殊 IPv6 URL，显式开关可放行本地测试源', async () => {
        await expect(assertFetchableUrl('ftp://example.com/feed')).rejects.toThrow('仅支持 http/https')
        await expect(assertFetchableUrl('file:///etc/passwd')).rejects.toThrow('仅支持 http/https')
        await expect(assertFetchableUrl('http://user:pass@example.com/feed')).rejects.toThrow('URL 不能包含凭据')
        await expect(assertFetchableUrl('http://127.0.0.1:8080/feed.xml')).rejects.toThrow('禁止访问本地或内网地址')
        await expect(assertFetchableUrl('http://example.com:0/feed')).rejects.toThrow('URL 端口不合法')
        await expect(assertFetchableUrl('http://localhost/feed.xml')).rejects.toThrow('禁止访问本地或内网地址')
        await expect(assertFetchableUrl('https://[::1]/feed.xml')).rejects.toThrow('禁止访问本地或内网地址')
        for (const ipv6Url of [
            'http://[::ffff:127.0.0.1]/feed.xml',
            'http://[::ffff:10.0.0.1]/',
            'http://[::ffff:169.254.169.254]/',
            'http://[::ffff:192.168.1.1]/',
            'http://[::127.0.0.1]/feed.xml',
            'http://[64:ff9b::a9fe:a9fe]/feed.xml',
            'http://[2002:a9fe:a9fe::]/feed.xml',
            'http://[ff02::1]/feed.xml',
        ]) {
            await expect(assertFetchableUrl(ipv6Url), ipv6Url).rejects.toThrow('禁止访问本地或内网地址')
        }

        process.env.ALLOW_PRIVATE_FEED_URLS = 'true'
        await expect(assertFetchableUrl('http://127.0.0.1:8080/feed.xml')).resolves.toBeUndefined()
    })

    it('生产环境仅凭 ALLOW_PRIVATE_FEED_URLS 不放行，需显式生产确认开关；元数据始终拒绝', async () => {
        process.env.NODE_ENV = 'production'
        process.env.ALLOW_PRIVATE_FEED_URLS = 'true'
        await expect(assertFetchableUrl('http://127.0.0.1:8080/feed.xml')).rejects.toThrow('禁止访问本地或内网地址')
        await expect(assertFetchableUrl('http://169.254.169.254/latest/meta-data')).rejects.toThrow('禁止访问本地或内网地址')

        process.env.ALLOW_PRIVATE_FEED_URLS_ALLOW_PRODUCTION = 'true'
        await expect(assertFetchableUrl('http://127.0.0.1:8080/feed.xml')).resolves.toBeUndefined()
        await expect(assertFetchableUrl('http://169.254.169.254/latest/meta-data')).rejects.toThrow('禁止访问本地或内网地址')
        await expect(assertFetchableUrl('http://[64:ff9b::a9fe:a9fe]/latest/meta-data')).rejects.toThrow('禁止访问本地或内网地址')
        await expect(assertFetchableUrl('http://metadata.google.internal/')).rejects.toThrow('禁止访问本地或内网地址')
    })

    it('解析目标与代理 URL 时返回固定连接 IP，拒绝私网/凭据代理', async () => {
        process.env.ALLOW_PRIVATE_FEED_URLS = 'true'
        const target = await resolveFetchableUrl('http://127.0.0.1:8080/feed.xml')
        expect(target.address).toBe('127.0.0.1')
        expect(target.family).toBe(4)
        expect(target.port).toBe(8080)
        const targetV6 = await resolveFetchableUrl('http://[::1]:8080/feed.xml')
        expect(targetV6.address).toBe('::1')
        expect(targetV6.family).toBe(6)

        const proxy = await resolveProxyUrl('socks5://127.0.0.1:1080')
        expect(proxy.address).toBe('127.0.0.1')
        expect(proxy.port).toBe(1080)
        await expect(resolveProxyUrl('http://user:pass@127.0.0.1:7890')).rejects.toThrow('代理 URL 不能包含凭据')

        delete process.env.ALLOW_PRIVATE_FEED_URLS
        await expect(assertFetchableProxyUrl('http://127.0.0.1:7890')).rejects.toThrow('禁止访问本地或内网地址')
        await expect(assertFetchableProxyUrl('http://169.254.169.254:80')).rejects.toThrow('禁止访问本地或内网地址')
        await expect(assertFetchableProxyUrl('ftp://127.0.0.1:21')).rejects.toThrow('仅支持 http/https/socks/socks5 代理协议')
    })
})
