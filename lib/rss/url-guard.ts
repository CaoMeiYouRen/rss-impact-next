/**
 * 订阅源拉取 URL 安全校验（SSRF 纵深防御）。
 *
 * 默认拒绝内网 / 环回 / 链路本地地址；自托管场景确需访问本机 RSSHub 等本地源时，
 * 显式设置 `ALLOW_PRIVATE_FEED_URLS=true` 放行（测试与本地开发环境通过该变量开启）。
 */
import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'

function ipv4FromMappedIpv6(raw: string): string | null {
    // URL 会将 [::ffff:127.0.0.1] 归一化为 [::ffff:7f00:1] 等十六进制双分组形式
    const match = /^(?:::ffff:|0:0:0:0:0:ffff:)([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(raw)
    if (!match) {
        return null
    }
    const high = Number.parseInt(match[1]!, 16)
    const low = Number.parseInt(match[2]!, 16)
    const value = ((high << 16) | low) >>> 0
    return `${(value >>> 24) & 255}.${(value >>> 16) & 255}.${(value >>> 8) & 255}.${value & 255}`
}

export function isPrivateIp(address: string): boolean {
    const raw = address.trim().toLowerCase().replace(/^\[|\]$/g, '')
    let mapped: string | null = null
    if (isIP(raw) === 4) {
        mapped = raw
    } else if (raw.startsWith('::ffff:')) {
        const mappedDirect = raw.slice(7)
        mapped = isIP(mappedDirect) === 4 ? mappedDirect : ipv4FromMappedIpv6(raw)
    } else {
        mapped = ipv4FromMappedIpv6(raw)
    }
    if (mapped && isIP(mapped) === 4) {
        const parts = mapped.split('.').map(Number)
        const [a, b] = parts
        if (a === undefined || b === undefined) {
            return true
        }
        return a === 0 || a === 10 || a === 127
            || (a === 100 && b >= 64 && b <= 127)
            || (a === 169 && b === 254)
            || (a === 172 && b >= 16 && b <= 31)
            || (a === 192 && b === 168)
            || a >= 224
    }
    if (isIP(raw) === 6) {
        if (raw === '::' || raw === '::1') {
            return true
        }
        const first = raw.split(':')[0] ?? ''
        if (/^f[cd][0-9a-f]{0,2}$/.test(first) || /^fe[89ab][0-9a-f]$/.test(first)) {
            return true
        }
        return false
    }
    return false
}

export function isPrivateHostname(hostname: string): boolean {
    const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '')
    return host === 'localhost' || host.endsWith('.localhost') || host === 'metadata.google.internal'
}

/** 校验目标 URL 协议为 http/https，且默认禁止内网 / 环回 / 元数据地址 */
export async function assertFetchableUrl(url: string): Promise<void> {
    let parsed: URL
    try {
        parsed = new URL(url)
    } catch {
        throw new Error('URL 格式不正确')
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        throw new Error('仅支持 http/https 协议')
    }
    if (process.env.ALLOW_PRIVATE_FEED_URLS === 'true') {
        return
    }
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '')
    if (isPrivateHostname(host)) {
        throw new Error('禁止访问本地或内网地址')
    }
    if (isIP(host)) {
        if (isPrivateIp(host)) {
            throw new Error('禁止访问本地或内网地址')
        }
        return
    }
    let addresses: { address: string }[]
    try {
        addresses = await lookup(host, { all: true, verbatim: true })
    } catch {
        throw new Error('无法解析目标主机')
    }
    if (addresses.length === 0 || addresses.some((item) => isPrivateIp(item.address))) {
        throw new Error('禁止访问本地或内网地址')
    }
}
