import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
    assertSafeHostname,
    assertSafeProxyUrl,
    assertSafeUrl,
    assertSafeUrlsInValue,
    isBlockedAddress,
    isSafeHttpUrl,
    isSafeProxyUrl,
    normalizeHostname,
    resolveOutboundProxyTarget,
    resolveOutboundTarget,
    SsrfBlockedError,
} from './url-guard'

const ENV_KEYS = [
    'SSRF_GUARD_ENABLED',
    'SSRF_ALLOW_PRIVATE_NETWORK',
    'SSRF_ALLOWED_CIDRS',
    'SSRF_BLOCKED_CIDRS',
    'ALLOW_PRIVATE_FEED_URLS',
    'ALLOW_PRIVATE_FEED_URLS_ALLOW_PRODUCTION',
] as const

let savedEnv: Record<string, string | undefined> = {}

const strictOptions = {
    allowPrivateNetwork: false,
    allowedCidrs: [],
    blockedCidrs: [],
}

const allowPrivateOptions = {
    allowPrivateNetwork: true,
    allowedCidrs: [],
    blockedCidrs: [],
}

beforeEach(() => {
    savedEnv = {}
    for (const key of ENV_KEYS) {
        savedEnv[key] = process.env[key]
        delete process.env[key]
    }
})

afterEach(() => {
    for (const key of ENV_KEYS) {
        const value = savedEnv[key]
        if (value === undefined) {
            delete process.env[key]
        } else {
            process.env[key] = value
        }
    }
})

describe('normalizeHostname', () => {
    it('去除方括号、末尾点、大小写与 zone 标记', () => {
        expect(normalizeHostname('[::1]')).toBe('::1')
        expect(normalizeHostname('Example.COM.')).toBe('example.com')
        expect(normalizeHostname(' 127.0.0.1. ')).toBe('127.0.0.1')
        expect(normalizeHostname('fe80::1%eth0')).toBe('fe80::1')
    })
})

describe('isBlockedAddress', () => {
    it.each([
        '127.0.0.1',
        '10.1.2.3',
        '172.16.0.1',
        '172.31.255.255',
        '192.168.1.1',
        '100.64.0.1',
        '169.254.169.254',
        '0.0.0.0',
        '::1',
        'fc00::1',
        'fe80::1',
        '::ffff:127.0.0.1',
        '::ffff:7f00:1',
        '::ffff:0:7f00:1',
        '::7f00:1',
        'fd00:ec2::254',
        '100.100.100.200',
        '64:ff9b::a9fe:a9fe',
        'ff02::1',
        '::ffff:808:808',
    ])('默认拒绝内网/保留/元数据及 IPv4-mapped IPv6 地址 %s', (address) => {
        expect(isBlockedAddress(address, strictOptions), address).toBe(true)
    })

    it.each(['8.8.8.8', '1.1.1.1', '2606:4700:4700::1111'])('放行公网地址 %s', (address) => {
        expect(isBlockedAddress(address, strictOptions), address).toBe(false)
    })

    it('显式放行私网时允许私网/回环/ULA，但仍拒绝元数据与链路本地', () => {
        expect(isBlockedAddress('10.1.2.3', allowPrivateOptions)).toBe(false)
        expect(isBlockedAddress('127.0.0.1', allowPrivateOptions)).toBe(false)
        expect(isBlockedAddress('::1', allowPrivateOptions)).toBe(false)
        expect(isBlockedAddress('fc00::1', allowPrivateOptions)).toBe(false)
        expect(isBlockedAddress('169.254.169.254', allowPrivateOptions)).toBe(true)
        expect(isBlockedAddress('100.100.100.200', allowPrivateOptions)).toBe(true)
        expect(isBlockedAddress('fd00:ec2::254', allowPrivateOptions)).toBe(true)
        expect(isBlockedAddress('fe80::1', allowPrivateOptions)).toBe(true)
        expect(isBlockedAddress('::ffff:169.254.169.254', allowPrivateOptions)).toBe(true)
    })

    it('显式 allowlist 优先级最高，可覆盖元数据/私网拒绝', () => {
        const options = {
            ...strictOptions,
            allowedCidrs: ['169.254.169.254/32', '10.0.0.0/8'],
        }
        expect(isBlockedAddress('169.254.169.254', options)).toBe(false)
        expect(isBlockedAddress('10.1.2.3', options)).toBe(false)
        expect(isBlockedAddress('10.1.2.3', strictOptions)).toBe(true)
        // IPv4-mapped/translated IPv6 仅显式 IPv4 CIDR allowlist 可放行
        const mappedOptions = { ...strictOptions, allowedCidrs: ['8.8.8.8/32'] }
        expect(isBlockedAddress('::ffff:808:808', mappedOptions)).toBe(false)
        expect(isBlockedAddress('::ffff:808:808', strictOptions)).toBe(true)
    })

    it('支持显式 denylist', () => {
        const options = { ...strictOptions, blockedCidrs: ['8.8.8.8/32'] }
        expect(isBlockedAddress('8.8.8.8', options)).toBe(true)
        expect(isBlockedAddress('8.8.8.8', strictOptions)).toBe(false)
    })

    it('无法识别的地址 fail-closed', () => {
        expect(isBlockedAddress('not-an-ip', strictOptions)).toBe(true)
        expect(isBlockedAddress('', strictOptions)).toBe(true)
    })
})

describe('环境变量口径与 RSS 源策略分离', () => {
    it('ALLOW_PRIVATE_FEED_URLS 不影响 Hook 出站守卫', async () => {
        process.env.ALLOW_PRIVATE_FEED_URLS = 'true'
        await expect(assertSafeUrl('http://127.0.0.1:3000/', strictOptions)).rejects.toBeInstanceOf(SsrfBlockedError)
        expect(isBlockedAddress('127.0.0.1')).toBe(true)
    })

    it('SSRF_ALLOW_PRIVATE_NETWORK 与 CIDR 环境变量生效', () => {
        process.env.SSRF_ALLOW_PRIVATE_NETWORK = 'true'
        expect(isBlockedAddress('127.0.0.1')).toBe(false)
        expect(isBlockedAddress('169.254.169.254')).toBe(true)
        delete process.env.SSRF_ALLOW_PRIVATE_NETWORK
        process.env.SSRF_ALLOWED_CIDRS = '127.0.0.1/32, 10.0.0.0/8'
        expect(isBlockedAddress('127.0.0.1')).toBe(false)
        expect(isBlockedAddress('192.168.1.1')).toBe(true)
        delete process.env.SSRF_ALLOWED_CIDRS
        process.env.SSRF_BLOCKED_CIDRS = '8.8.8.8/32'
        expect(isBlockedAddress('8.8.8.8')).toBe(true)
        process.env.SSRF_BLOCKED_CIDRS = 'not-a-cidr'
        expect(isBlockedAddress('8.8.8.8')).toBe(false)
    })

    it('SSRF_GUARD_ENABLED=false 可显式关闭校验，但仍校验 URL 基础格式', async () => {
        process.env.SSRF_GUARD_ENABLED = 'false'
        expect(isBlockedAddress('127.0.0.1')).toBe(false)
        await expect(assertSafeUrl('http://127.0.0.1:3000/')).resolves.toBeInstanceOf(URL)
        await expect(assertSafeUrl('ftp://example.com/')).rejects.toBeInstanceOf(SsrfBlockedError)
        await expect(assertSafeUrl('http://user:pass@example.com/')).rejects.toBeInstanceOf(SsrfBlockedError)
        await expect(assertSafeHostname('127.0.0.1')).resolves.toBeUndefined()
    })
})

describe('assertSafeUrl / assertSafeHostname', () => {
    it('拒绝非 http(s)、凭据 URL 与内网/IPv6 映射 URL', async () => {
        for (const url of [
            'ftp://example.com/file',
            'file:///etc/passwd',
            'not-a-url',
            'http://',
            'http://user:pass@example.com/',
        ]) {
            await expect(assertSafeUrl(url, strictOptions), url).rejects.toBeInstanceOf(SsrfBlockedError)
        }
        for (const url of [
            'http://127.0.0.1:3000/',
            'http://169.254.169.254/latest/meta-data/',
            'http://10.0.0.1/',
            'http://[::1]:3000/',
            'http://[::ffff:127.0.0.1]/',
            'http://[::ffff:0:7f00:1]/',
            'http://2130706433/',
            'http://0177.0.0.1/',
            'http://localhost:3000/',
            'http://metadata.google.internal/',
        ]) {
            await expect(assertSafeUrl(url, strictOptions), url).rejects.toBeInstanceOf(SsrfBlockedError)
        }
    })

    it('允许公网 URL 字面量与显式私网放行，但元数据始终拒绝', async () => {
        await expect(assertSafeUrl('https://8.8.8.8/path', strictOptions)).resolves.toBeInstanceOf(URL)
        await expect(assertSafeUrl('http://127.0.0.1:3000/', allowPrivateOptions)).resolves.toBeInstanceOf(URL)
        await expect(assertSafeUrl('http://169.254.169.254/', allowPrivateOptions)).rejects.toBeInstanceOf(SsrfBlockedError)
        await expect(assertSafeUrl('http://metadata.google.internal/', allowPrivateOptions)).rejects.toBeInstanceOf(SsrfBlockedError)
    })

    it('assertSafeHostname 校验主机名格式、IP 与内部主机名', async () => {
        await expect(assertSafeHostname('8.8.8.8', strictOptions)).resolves.toBeUndefined()
        await expect(assertSafeHostname('127.0.0.1', strictOptions)).rejects.toBeInstanceOf(SsrfBlockedError)
        await expect(assertSafeHostname('169.254.169.254', allowPrivateOptions)).rejects.toBeInstanceOf(SsrfBlockedError)
        await expect(assertSafeHostname('127.0.0.1', allowPrivateOptions)).resolves.toBeUndefined()
        await expect(assertSafeHostname('localhost', strictOptions)).rejects.toBeInstanceOf(SsrfBlockedError)
        await expect(assertSafeHostname('localhost', allowPrivateOptions)).resolves.toBeUndefined()
        for (const host of ['', 'http://example.com', 'example.com/path', 'exa mple.com']) {
            await expect(assertSafeHostname(host, allowPrivateOptions), host).rejects.toBeInstanceOf(SsrfBlockedError)
        }
    })
})

describe('同步 URL 校验与代理校验', () => {
    it('isSafeHttpUrl 接受公网并拒绝内网/单标签/凭据/非法协议', () => {
        expect(isSafeHttpUrl('https://example.com/feed.xml', strictOptions)).toBe(true)
        expect(isSafeHttpUrl('http://127.0.0.1:3000', strictOptions)).toBe(false)
        expect(isSafeHttpUrl('http://169.254.169.254/', strictOptions)).toBe(false)
        expect(isSafeHttpUrl('http://localhost:3000', strictOptions)).toBe(false)
        expect(isSafeHttpUrl('http://hass:8123', strictOptions)).toBe(false)
        expect(isSafeHttpUrl('http://127.0.0.1:3000', allowPrivateOptions)).toBe(true)
        expect(isSafeHttpUrl('http://hass:8123', allowPrivateOptions)).toBe(true)
        expect(isSafeHttpUrl('http://169.254.169.254/', allowPrivateOptions)).toBe(false)
        expect(isSafeHttpUrl('ftp://example.com/file', strictOptions)).toBe(false)
        expect(isSafeHttpUrl('http://user:pass@example.com/', strictOptions)).toBe(false)
        expect(isSafeHttpUrl('not-a-url', strictOptions)).toBe(false)
    })

    it('isSafeProxyUrl / assertSafeProxyUrl 拒绝内网、元数据、凭据与非法协议', async () => {
        expect(isSafeProxyUrl('http://proxy.example.com:8080', strictOptions)).toBe(true)
        expect(isSafeProxyUrl('socks5://proxy.example.com:1080', strictOptions)).toBe(true)
        expect(isSafeProxyUrl('http://127.0.0.1:8080', strictOptions)).toBe(false)
        expect(isSafeProxyUrl('socks5://10.0.0.1:1080', strictOptions)).toBe(false)
        expect(isSafeProxyUrl('http://localhost:8080', strictOptions)).toBe(false)
        expect(isSafeProxyUrl('http://169.254.169.254:80', allowPrivateOptions)).toBe(false)
        expect(isSafeProxyUrl('http://127.0.0.1:8080', allowPrivateOptions)).toBe(true)
        expect(isSafeProxyUrl('ftp://proxy.example.com:21', strictOptions)).toBe(false)
        expect(isSafeProxyUrl('http://user:pass@proxy.example.com:8080', strictOptions)).toBe(false)
        expect(isSafeProxyUrl('http://[::1]:8080', strictOptions)).toBe(false)
        expect(isSafeProxyUrl('http://2130706433:8080', strictOptions)).toBe(false)

        await expect(assertSafeProxyUrl('ftp://proxy.example.com:21', strictOptions)).rejects.toBeInstanceOf(SsrfBlockedError)
        await expect(assertSafeProxyUrl('http://user:pass@proxy.example.com:8080', strictOptions)).rejects.toBeInstanceOf(SsrfBlockedError)
        await expect(assertSafeProxyUrl('http://127.0.0.1:8080', strictOptions)).rejects.toBeInstanceOf(SsrfBlockedError)
        await expect(assertSafeProxyUrl('http://127.0.0.1:8080', allowPrivateOptions)).resolves.toBeInstanceOf(URL)
    })
})

describe('assertSafeUrlsInValue 与目标解析', () => {
    it('递归校验嵌套 URL，并跳过 skipKeys 指定键', async () => {
        await expect(assertSafeUrlsInValue({
            url: 'https://example.com/',
            nested: { list: ['https://example.com/a', 'http://127.0.0.1:3000/'] },
        }, strictOptions)).rejects.toBeInstanceOf(SsrfBlockedError)
        await expect(assertSafeUrlsInValue({
            url: 'https://example.com/',
            text: 'not a url',
            number: 1,
        }, strictOptions)).resolves.toBeUndefined()
        await expect(assertSafeUrlsInValue({
            PROXY_URL: 'http://127.0.0.1:7890/',
            url: 'https://example.com/',
        }, { ...strictOptions, skipKeys: ['proxy_url'] })).resolves.toBeUndefined()
        // skipKeys 精确匹配，不再按子串跳过
        await expect(assertSafeUrlsInValue({
            PROXY_URL: 'http://127.0.0.1:7890/',
        }, { ...strictOptions, skipKeys: ['proxy'] })).rejects.toBeInstanceOf(SsrfBlockedError)

        let deep: Record<string, unknown> = { url: 'http://127.0.0.1:7890/' }
        for (let index = 0; index < 10; index++) {
            deep = { nested: deep }
        }
        await expect(assertSafeUrlsInValue(deep, strictOptions)).rejects.toBeInstanceOf(SsrfBlockedError)
    })

    it('解析目标/代理返回固定连接 IP 并拒绝内网与凭据', async () => {
        const target = await resolveOutboundTarget('http://127.0.0.1:8080/path?x=1', allowPrivateOptions)
        expect(target.address).toBe('127.0.0.1')
        expect(target.family).toBe(4)
        expect(target.port).toBe(8080)
        expect(target.hostname).toBe('127.0.0.1')

        const targetV6 = await resolveOutboundTarget('http://[::1]:8080/path', allowPrivateOptions)
        expect(targetV6.address).toBe('::1')
        expect(targetV6.family).toBe(6)

        const proxy = await resolveOutboundProxyTarget('socks5://127.0.0.1:1080', allowPrivateOptions)
        expect(proxy.address).toBe('127.0.0.1')
        expect(proxy.port).toBe(1080)

        await expect(resolveOutboundTarget('http://127.0.0.1:8080/', strictOptions)).rejects.toBeInstanceOf(SsrfBlockedError)
        await expect(resolveOutboundTarget('http://169.254.169.254/', allowPrivateOptions)).rejects.toBeInstanceOf(SsrfBlockedError)
        await expect(resolveOutboundProxyTarget('http://user:pass@127.0.0.1:7890', allowPrivateOptions))
            .rejects.toBeInstanceOf(SsrfBlockedError)
        await expect(resolveOutboundTarget('http://example.com:0/', allowPrivateOptions)).rejects.toBeInstanceOf(SsrfBlockedError)
    })
})
