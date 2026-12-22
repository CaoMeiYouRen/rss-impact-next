/**
 * 订阅源/出站请求 URL 安全校验（SSRF 纵深防御）。
 *
 * - 默认拒绝内网 / 环回 / 链路本地 / 云元数据 / 非公网可路由 IPv6 段
 * - 解析 DNS 后固定连接 IP，避免校验与实际连接之间的 DNS rebinding（TOCTOU）
 * - 自托管场景确需访问本机 RSSHub 等本地源时，显式设置 `ALLOW_PRIVATE_FEED_URLS=true`；
 *   生产环境需额外设置 `ALLOW_PRIVATE_FEED_URLS_ALLOW_PRODUCTION=true` 才允许放行私网
 */
import { lookup } from 'node:dns/promises'
import { BlockList, isIP } from 'node:net'

export interface ResolvedTarget {
    url: URL
    hostname: string
    port: number
    address: string
    family: 4 | 6
    protocol: string
}

export interface ResolveFetchableUrlOptions {
    /** 允许的协议（默认 http/https） */
    allowedProtocols?: string[]
    /** 是否允许私网/环回（默认读取环境变量策略） */
    allowPrivate?: boolean
}

function addCidrs(blockList: BlockList, cidrs: string[], type: 'ipv4' | 'ipv6'): void {
    for (const cidr of cidrs) {
        const [address, prefixText] = cidr.split('/')
        if (!address) {
            continue
        }
        if (prefixText === undefined) {
            blockList.addAddress(address, type)
        } else {
            blockList.addSubnet(address, Number(prefixText), type)
        }
    }
}

const PRIVATE_IPV4_RANGES = [
    '0.0.0.0/8',
    '10.0.0.0/8',
    '100.64.0.0/10',
    '127.0.0.0/8',
    '169.254.0.0/16',
    '172.16.0.0/12',
    '192.0.0.0/24',
    '192.0.2.0/24',
    '192.88.99.0/24',
    '192.168.0.0/16',
    '198.18.0.0/15',
    '198.51.100.0/24',
    '203.0.113.0/24',
    '224.0.0.0/4',
    '240.0.0.0/4',
]

const PRIVATE_IPV6_RANGES = [
    '::/96', // 含未指定、环回与已废弃 IPv4-compatible 地址（如 ::127.0.0.1）
    '::1/128',
    '64:ff9b::/96', // NAT64
    '64:ff9b:1::/48',
    '100::/64', // Discard
    '2001::/32', // Teredo
    '2001:2::/48', // Benchmarking
    '2001:10::/28', // ORCHID
    '2001:20::/28', // ORCHIDv2
    '2001:db8::/32',
    '2002::/16', // 6to4
    '3fff::/20', // Documentation
    'fc00::/7', // ULA
    'fe80::/10', // 链路本地
    'fec0::/10', // 已废弃站点本地
    'ff00::/8', // 组播
]

const METADATA_IPV4_RANGES = [
    '169.254.169.254/32',
    '169.254.170.2/32',
    '100.100.100.200/32',
]

const METADATA_IPV6_RANGES = [
    'fd00:ec2::254/128',
    'fe80::a9fe:a9fe/128',
]

const privateIpv4List = new BlockList()
addCidrs(privateIpv4List, PRIVATE_IPV4_RANGES, 'ipv4')
const privateIpv6List = new BlockList()
addCidrs(privateIpv6List, PRIVATE_IPV6_RANGES, 'ipv6')
const metadataIpv4List = new BlockList()
addCidrs(metadataIpv4List, METADATA_IPV4_RANGES, 'ipv4')
const metadataIpv6List = new BlockList()
addCidrs(metadataIpv6List, METADATA_IPV6_RANGES, 'ipv6')

function normalizeIp(address: string): string {
    return address.trim().toLowerCase().replace(/^\[|\]$/g, '').split('%')[0] ?? ''
}

function extractMappedIpv4(raw: string): string | null {
    if (isIP(raw) === 4) {
        return raw
    }
    const direct = raw.startsWith('::ffff:') ? raw.slice(7) : null
    if (direct && isIP(direct) === 4) {
        return direct
    }
    const match = /^(?:::ffff:|0:0:0:0:0:ffff:)([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(raw)
    if (!match) {
        return null
    }
    const high = Number.parseInt(match[1]!, 16)
    const low = Number.parseInt(match[2]!, 16)
    const value = ((high << 16) | low) >>> 0
    return `${(value >>> 24) & 255}.${(value >>> 16) & 255}.${(value >>> 8) & 255}.${value & 255}`
}

function ipv6ToBytes(input: string): number[] | null {
    let raw = normalizeIp(input)
    if (isIP(raw) !== 6) {
        return null
    }
    if (raw.includes('.')) {
        const lastColon = raw.lastIndexOf(':')
        const ipv4Part = raw.slice(lastColon + 1)
        if (isIP(ipv4Part) !== 4) {
            return null
        }
        const octets = ipv4Part.split('.').map(Number)
        const high = ((octets[0]! << 8) | octets[1]!).toString(16)
        const low = ((octets[2]! << 8) | octets[3]!).toString(16)
        raw = `${raw.slice(0, lastColon + 1)}${high}:${low}`
    }
    const halves = raw.split('::')
    if (halves.length > 2) {
        return null
    }
    const left = halves[0] ? halves[0].split(':') : []
    const right = halves.length === 2 && halves[1] ? halves[1].split(':') : []
    const missing = 8 - left.length - right.length
    if (halves.length === 1 ? left.length !== 8 : missing < 0) {
        return null
    }
    const zeros: string[] = []
    for (let index = 0; index < Math.max(0, missing); index++) {
        zeros.push('0')
    }
    const groups: string[] = [...left, ...zeros, ...right]
    if (groups.length !== 8) {
        return null
    }
    const bytes: number[] = []
    for (const group of groups) {
        if (!/^[0-9a-f]{1,4}$/iu.test(group)) {
            return null
        }
        const value = Number.parseInt(group, 16)
        bytes.push((value >> 8) & 0xff, value & 0xff)
    }
    return bytes
}

/** 是否云元数据地址（即使显式允许私网也必须拒绝，包括 IPv6 内嵌 IPv4 形式） */
export function isMetadataIp(address: string): boolean {
    const raw = normalizeIp(address)
    if (isIP(raw) === 4) {
        return metadataIpv4List.check(raw, 'ipv4')
    }
    if (isIP(raw) !== 6) {
        return false
    }
    if (metadataIpv6List.check(raw, 'ipv6')) {
        return true
    }
    const bytes = ipv6ToBytes(raw)
    if (!bytes) {
        return false
    }
    const embeddedIpv4 = `${bytes[12]}.${bytes[13]}.${bytes[14]}.${bytes[15]}`
    return metadataIpv4List.check(embeddedIpv4, 'ipv4')
}

export function isPrivateIp(address: string): boolean {
    const raw = normalizeIp(address)
    if (!raw) {
        return false
    }
    const version = isIP(raw)
    if (version === 4) {
        return privateIpv4List.check(raw, 'ipv4')
    }
    if (raw.startsWith('::ffff:')) {
        const mapped = extractMappedIpv4(raw)
        if (!mapped || isIP(mapped) !== 4) {
            return true
        }
        return privateIpv4List.check(mapped, 'ipv4')
    }
    if (version === 6) {
        return privateIpv6List.check(raw, 'ipv6')
    }
    return false
}

export function isPrivateHostname(hostname: string): boolean {
    const raw = normalizeIp(hostname).replace(/\.$/, '')
    return raw === 'localhost' || raw.endsWith('.localhost') || raw === 'metadata.google.internal'
}

export function isPrivateNetworkAllowed(): boolean {
    if (process.env.ALLOW_PRIVATE_FEED_URLS !== 'true') {
        return false
    }
    if (process.env.NODE_ENV === 'production' && process.env.ALLOW_PRIVATE_FEED_URLS_ALLOW_PRODUCTION !== 'true') {
        return false
    }
    return true
}

function isMetadataHostname(hostname: string): boolean {
    return normalizeIp(hostname).replace(/\.$/, '') === 'metadata.google.internal'
}

async function lookupWithTimeout(host: string): Promise<{ address: string, family: number }[]> {
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
        return await Promise.race([
            lookup(host, { all: true, order: 'verbatim' }),
            new Promise<never>((_, reject) => {
                timer = setTimeout(() => reject(new Error('无法解析目标主机')), 5000)
            }),
        ])
    } finally {
        if (timer) {
            clearTimeout(timer)
        }
    }
}

async function resolveHost(hostname: string, allowPrivate: boolean): Promise<{ address: string, family: 4 | 6 }> {
    const host = normalizeIp(hostname)
    if (!host) {
        throw new Error('URL 主机不能为空')
    }
    if (isMetadataHostname(host)) {
        throw new Error('禁止访问本地或内网地址')
    }
    if (isIP(host)) {
        if (isMetadataIp(host)) {
            throw new Error('禁止访问本地或内网地址')
        }
        if (isPrivateIp(host) && !allowPrivate) {
            throw new Error('禁止访问本地或内网地址')
        }
        return { address: host, family: isIP(host) === 6 ? 6 : 4 }
    }
    if (isPrivateHostname(host)) {
        if (!allowPrivate) {
            throw new Error('禁止访问本地或内网地址')
        }
        // 本地主机名仍需解析出可固定连接的真实 IP
    }
    let addresses: { address: string, family: number }[]
    try {
        addresses = await lookupWithTimeout(host)
    } catch (error) {
        if (error instanceof Error && error.message === '禁止访问本地或内网地址') {
            throw error
        }
        throw new Error('无法解析目标主机')
    }
    if (addresses.length === 0) {
        throw new Error('无法解析目标主机')
    }
    if (addresses.some((item) => isMetadataIp(item.address))) {
        throw new Error('禁止访问本地或内网地址')
    }
    const containsPrivate = addresses.some((item) => isPrivateIp(item.address))
    if (containsPrivate && !allowPrivate) {
        throw new Error('禁止访问本地或内网地址')
    }
    const chosen = addresses.find((item) => isIP(item.address) === 4) ?? addresses[0]!
    return {
        address: normalizeIp(chosen.address),
        family: isIP(chosen.address) === 6 ? 6 : 4,
    }
}

/** 解析并校验目标 URL，返回固定连接 IP 结果（供连接层使用，防止 DNS rebinding） */
export async function resolveFetchableUrl(
    rawUrl: string,
    options: ResolveFetchableUrlOptions = {},
): Promise<ResolvedTarget> {
    let parsed: URL
    try {
        parsed = new URL(rawUrl)
    } catch {
        throw new Error('URL 格式不正确')
    }
    const allowedProtocols = options.allowedProtocols ?? ['http:', 'https:']
    if (!allowedProtocols.includes(parsed.protocol)) {
        throw new Error('仅支持 http/https 协议')
    }
    if (parsed.username || parsed.password) {
        throw new Error('URL 不能包含凭据')
    }
    const allowPrivate = options.allowPrivate ?? isPrivateNetworkAllowed()
    const { address, family } = await resolveHost(parsed.hostname, allowPrivate)
    const hostname = normalizeIp(parsed.hostname)
    const defaultPort = parsed.protocol === 'https:' ? 443 : 80
    const port = Number(parsed.port || defaultPort)
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
        throw new Error('URL 端口不合法')
    }
    return {
        url: parsed,
        hostname,
        port,
        address,
        family,
        protocol: parsed.protocol,
    }
}

/** 校验代理 URL 并返回固定代理连接 IP（默认禁止私网/元数据，拒绝 URL 内嵌凭据） */
export async function resolveProxyUrl(rawUrl: string): Promise<ResolvedTarget> {
    let parsed: URL
    try {
        parsed = new URL(rawUrl)
    } catch {
        throw new Error('代理 URL 格式不正确')
    }
    const allowedProtocols = ['http:', 'https:', 'socks:', 'socks5:']
    if (!allowedProtocols.includes(parsed.protocol)) {
        throw new Error('仅支持 http/https/socks/socks5 代理协议')
    }
    if (parsed.username || parsed.password) {
        throw new Error('代理 URL 不能包含凭据')
    }
    const hostname = normalizeIp(parsed.hostname)
    if (!hostname) {
        throw new Error('代理 URL 主机不能为空')
    }
    const allowPrivate = isPrivateNetworkAllowed()
    const { address, family } = await resolveHost(hostname, allowPrivate)
    let defaultPort = 1080
    if (parsed.protocol === 'https:') {
        defaultPort = 443
    } else if (parsed.protocol === 'http:') {
        defaultPort = 80
    }
    const port = Number(parsed.port || defaultPort)
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
        throw new Error('代理 URL 端口不合法')
    }
    return {
        url: parsed,
        hostname,
        port,
        address,
        family,
        protocol: parsed.protocol,
    }
}

/** 校验目标 URL 协议为 http/https，且默认禁止内网 / 环回 / 元数据地址 */
export async function assertFetchableUrl(url: string): Promise<void> {
    await resolveFetchableUrl(url)
}

/** 校验代理 URL（协议、主机、私网/元数据与凭据） */
export async function assertFetchableProxyUrl(url: string): Promise<void> {
    await resolveProxyUrl(url)
}
