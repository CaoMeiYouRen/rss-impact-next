/**
 * Hook / 出站请求共享 SSRF 守卫（与 RSS 源的 ALLOW_PRIVATE_FEED_URLS 策略完全分离）
 *
 * 策略来源：
 * - SSRF_GUARD_ENABLED（默认 true，仅显式 false 关闭）
 * - SSRF_ALLOW_PRIVATE_NETWORK（默认 false，仅显式 true 放行私网/回环/CGNAT/ULA）
 * - SSRF_ALLOWED_CIDRS（逗号分隔，优先级最高）
 * - SSRF_BLOCKED_CIDRS（逗号分隔，额外封禁）
 *
 * 云元数据、链路本地、保留、组播等地址始终拒绝（显式 allowlist 除外）。
 * 直连和代理场景都在发起连接前解析并固定连接 IP，避免 DNS rebinding / TOCTOU；
 * 每一跳重定向重新解析校验。
 */
import { lookup as dnsLookup, type LookupAddress, type LookupOptions } from 'node:dns'
import { lookup as dnsLookupPromise } from 'node:dns/promises'
import { BlockList, isIP } from 'node:net'
import { Agent as HttpAgent } from 'node:http'
import { Agent as HttpsAgent } from 'node:https'

export interface SsrfGuardOptions {
    /** 是否放行私网/回环/CGNAT/ULA 地址，默认读取 SSRF_ALLOW_PRIVATE_NETWORK */
    allowPrivateNetwork?: boolean
    /** 额外放行的 CIDR，优先级最高，默认读取 SSRF_ALLOWED_CIDRS */
    allowedCidrs?: string[]
    /** 额外封禁的 CIDR，默认读取 SSRF_BLOCKED_CIDRS */
    blockedCidrs?: string[]
    /** 是否启用 SSRF 校验，默认读取 SSRF_GUARD_ENABLED */
    guardEnabled?: boolean
}

export interface AssertSafeUrlOptions extends SsrfGuardOptions {
    /**
     * 是否在请求前做一次 DNS 预检。
     * 直连场景应依赖连接时的 lookup/固定 IP 校验，避免两次解析之间的 TOCTOU；
     * 走代理或第三方库自行连接时无法固定目标 IP，需要在请求前预检。
     */
    resolve?: boolean
}

export type SafeLookupFunction = (
    hostname: string,
    options: LookupOptions | number,
    callback: (error: NodeJS.ErrnoException | null, address?: string | LookupAddress[], family?: number) => void,
) => void

export interface ResolvedTarget {
    url: URL
    hostname: string
    port: number
    address: string
    family: 4 | 6
    protocol: string
}

export class SsrfBlockedError extends Error {
    readonly hostname?: string

    constructor(message: string, hostname?: string) {
        super(message)
        this.name = 'SsrfBlockedError'
        this.hostname = hostname
    }
}

type AddressType = 'ipv4' | 'ipv6'

interface ParsedCidr {
    address: string
    prefix?: number
    type: AddressType
}

interface SsrfGuardContext {
    guardEnabled: boolean
    allowPrivateNetwork: boolean
    allowed: BlockList
    blocked: BlockList
    metadata: BlockList
    alwaysBlocked: BlockList
    private: BlockList
}

// 私网/环回/CGNAT/ULA：SSRF_ALLOW_PRIVATE_NETWORK=true 时放行
const PRIVATE_RANGES = [
    '10.0.0.0/8',
    '100.64.0.0/10',
    '127.0.0.0/8',
    '172.16.0.0/12',
    '192.168.0.0/16',
    '::1/128',
    'fc00::/7',
]

// 链路本地、保留、组播、NAT64/6to4/Teredo 等：任何情况下都拒绝（显式 allowlist 除外）
const ALWAYS_BLOCKED_RANGES = [
    '0.0.0.0/8',
    '169.254.0.0/16',
    '192.0.0.0/24',
    '192.0.2.0/24',
    '192.88.99.0/24',
    '198.18.0.0/15',
    '198.51.100.0/24',
    '203.0.113.0/24',
    '224.0.0.0/4',
    '240.0.0.0/4',
    '::/128',
    '::/96',
    '64:ff9b::/96',
    '64:ff9b:1::/48',
    '100::/64',
    '2001::/32',
    '2001:2::/48',
    '2001:10::/28',
    '2001:20::/28',
    '2001:db8::/32',
    '2002::/16',
    '3fff::/20',
    'fe80::/10',
    'fec0::/10',
    'ff00::/8',
]

// 云厂商元数据地址：即使放行私网也必须拒绝（显式 allowlist 除外）
const METADATA_ADDRESSES = [
    '169.254.169.254',
    '169.254.170.2',
    '100.100.100.200',
    'fd00:ec2::254',
    'fe80::a9fe:a9fe',
]

const privateBlockList = createRangeBlockList(PRIVATE_RANGES)
const alwaysBlockedBlockList = createRangeBlockList(ALWAYS_BLOCKED_RANGES)
const metadataBlockList = createRangeBlockList(METADATA_ADDRESSES)

const contextCache = new Map<string, SsrfGuardContext>()

function parseCidr(cidr: string): ParsedCidr | null {
    const [rawAddress, rawPrefix] = String(cidr ?? '').trim().split('/')
    const address = normalizeHostname(rawAddress ?? '')
    const family = isIP(address)
    if (!family) {
        return null
    }
    const type: AddressType = family === 6 ? 'ipv6' : 'ipv4'
    if (rawPrefix === undefined || rawPrefix === '') {
        return { address, type }
    }
    const prefixNumber = Number(rawPrefix)
    const maxPrefix = family === 6 ? 128 : 32
    if (!Number.isInteger(prefixNumber) || prefixNumber < 0 || prefixNumber > maxPrefix) {
        return null
    }
    return { address, prefix: prefixNumber, type }
}

function addCidrToBlockList(blockList: BlockList, parsed: ParsedCidr): void {
    if (typeof parsed.prefix === 'number') {
        blockList.addSubnet(parsed.address, parsed.prefix, parsed.type)
    } else {
        blockList.addAddress(parsed.address, parsed.type)
    }
}

function createRangeBlockList(ranges: string[]): BlockList {
    const blockList = new BlockList()
    for (const range of ranges) {
        const parsed = parseCidr(range)
        if (parsed) {
            addCidrToBlockList(blockList, parsed)
        }
    }
    return blockList
}

function createCidrBlockList(cidrs: string[]): BlockList {
    const blockList = new BlockList()
    for (const cidr of cidrs) {
        const parsed = parseCidr(cidr)
        if (parsed) {
            addCidrToBlockList(blockList, parsed)
        }
    }
    return blockList
}

/** 读取环境变量中的 SSRF 策略（每次动态读取，便于测试与热更新配置） */
export function getSsrfGuardEnvOptions(): Required<Pick<SsrfGuardOptions, 'allowPrivateNetwork' | 'allowedCidrs' | 'blockedCidrs' | 'guardEnabled'>> {
    const parseCidrs = (value?: string): string[] => (value ?? '')
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean)
    return {
        guardEnabled: process.env.SSRF_GUARD_ENABLED !== 'false',
        allowPrivateNetwork: process.env.SSRF_ALLOW_PRIVATE_NETWORK === 'true',
        allowedCidrs: parseCidrs(process.env.SSRF_ALLOWED_CIDRS),
        blockedCidrs: parseCidrs(process.env.SSRF_BLOCKED_CIDRS),
    }
}

export function isSsrfGuardEnabled(): boolean {
    return process.env.SSRF_GUARD_ENABLED !== 'false'
}

function getContext(options: SsrfGuardOptions = {}): SsrfGuardContext {
    const env = getSsrfGuardEnvOptions()
    const guardEnabled = options.guardEnabled ?? env.guardEnabled
    const allowPrivateNetwork = options.allowPrivateNetwork ?? env.allowPrivateNetwork
    const allowedCidrs = options.allowedCidrs ?? env.allowedCidrs
    const blockedCidrs = options.blockedCidrs ?? env.blockedCidrs
    const key = [guardEnabled, allowPrivateNetwork, allowedCidrs.join(','), blockedCidrs.join(',')].join('|')
    let context = contextCache.get(key)
    if (!context) {
        context = {
            guardEnabled,
            allowPrivateNetwork,
            allowed: createCidrBlockList(allowedCidrs),
            blocked: createCidrBlockList(blockedCidrs),
            metadata: metadataBlockList,
            alwaysBlocked: alwaysBlockedBlockList,
            private: privateBlockList,
        }
        contextCache.set(key, context)
    }
    return context
}

/** 统一主机名格式：转小写、去掉 IPv6 方括号、末尾点与 zone 标记 */
export function normalizeHostname(hostname: string): string {
    let host = String(hostname ?? '').trim().toLowerCase()
    if (host.startsWith('[') && host.endsWith(']')) {
        host = host.slice(1, -1)
    }
    host = host.replace(/%.*$/, '')
    return host.replace(/\.+$/, '')
}

function canonicalizeAddress(host: string): string {
    if (isIP(host) !== 6) {
        return host
    }
    try {
        const hostname = new URL(`http://[${host}]/`).hostname
        return normalizeHostname(hostname)
    } catch {
        return host
    }
}

function ipv6ToBytes(input: string): number[] | null {
    let raw = normalizeHostname(input)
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
    const zeros = Array.from({ length: Math.max(0, missing) }, () => '0')
    const groups = [...left, ...zeros, ...right]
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

/**
 * 提取 IPv4-mapped (`::ffff:0:0/96`) 或 IPv4-translated (`::ffff:0:0/96`) 内嵌的 IPv4 地址
 */
function extractEmbeddedIpv4(raw: string): string | null {
    if (isIP(raw) === 4) {
        return raw
    }
    if (isIP(raw) !== 6) {
        return null
    }
    const bytes = ipv6ToBytes(raw)
    if (!bytes) {
        return null
    }
    const isMapped = bytes.slice(0, 10).every((byte) => byte === 0) && bytes[10] === 0xff && bytes[11] === 0xff
    const isTranslated = bytes.slice(0, 8).every((byte) => byte === 0)
        && bytes[8] === 0xff && bytes[9] === 0xff && bytes[10] === 0 && bytes[11] === 0
    if (!isMapped && !isTranslated) {
        return null
    }
    return `${bytes[12]}.${bytes[13]}.${bytes[14]}.${bytes[15]}`
}

function checkBlockedInContext(host: string, type: AddressType, context: SsrfGuardContext): boolean {
    if (context.allowed.check(host, type)) {
        return false
    }
    // ::/96 用于拦截 IPv4-compatible 地址（如 ::127.0.0.1），因此 ::1 需要单独判断
    if (host === '::1') {
        return !context.allowPrivateNetwork
    }
    if (context.metadata.check(host, type)) {
        return true
    }
    if (context.blocked.check(host, type)) {
        return true
    }
    if (context.alwaysBlocked.check(host, type)) {
        return true
    }
    if (context.private.check(host, type)) {
        return !context.allowPrivateNetwork
    }
    return false
}

function isBlockedIpWithContext(address: string, context: SsrfGuardContext): boolean {
    if (!context.guardEnabled) {
        return false
    }
    const host = canonicalizeAddress(normalizeHostname(address))
    const family = isIP(host)
    if (!family) {
        return true
    }
    if (family === 4) {
        return checkBlockedInContext(host, 'ipv4', context)
    }
    // 显式 IPv6 allowlist 优先
    if (context.allowed.check(host, 'ipv6')) {
        return false
    }
    // IPv4-mapped / translated IPv6 默认一律拒绝（规划安全口径），仅显式 IPv4 allowlist 可放行
    const embeddedIpv4 = extractEmbeddedIpv4(host)
    if (embeddedIpv4) {
        if (context.allowed.check(embeddedIpv4, 'ipv4')) {
            return false
        }
        return true
    }
    return checkBlockedInContext(host, 'ipv6', context)
}

/** 判断一个 IP 地址是否应当被拒绝（无法识别的地址 fail-closed） */
export function isBlockedAddress(address: string, options: SsrfGuardOptions = {}): boolean {
    return isBlockedIpWithContext(address, getContext(options))
}

function isMetadataHostname(hostname: string): boolean {
    const host = normalizeHostname(hostname)
    return host === 'metadata.google.internal' || host.endsWith('.metadata.google.internal')
}

function isLocalHostname(hostname: string): boolean {
    const host = normalizeHostname(hostname)
    return host === 'localhost' || host.endsWith('.localhost')
}

function parseHttpUrl(rawUrl: string): URL {
    let url: URL
    try {
        url = new URL(rawUrl)
    } catch {
        throw new SsrfBlockedError('无效的 URL')
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        throw new SsrfBlockedError(`不支持的协议：${url.protocol}`)
    }
    if (url.username || url.password) {
        throw new SsrfBlockedError('URL 中不允许包含用户名或密码')
    }
    if (!url.hostname) {
        throw new SsrfBlockedError('URL 缺少主机名')
    }
    return url
}

function parseProxyUrl(rawUrl: string): URL {
    let url: URL
    try {
        url = new URL(rawUrl)
    } catch {
        throw new SsrfBlockedError('无效的代理 URL')
    }
    if (!['http:', 'https:', 'socks:', 'socks5:'].includes(url.protocol)) {
        throw new SsrfBlockedError(`不支持的代理协议：${url.protocol}`)
    }
    if (url.username || url.password) {
        throw new SsrfBlockedError('代理 URL 中不允许包含用户名或密码')
    }
    if (!url.hostname) {
        throw new SsrfBlockedError('代理 URL 缺少主机名')
    }
    return url
}

function lookupWithTimeout(hostname: string, timeoutMs = 5000): Promise<LookupAddress[]> {
    let timer: ReturnType<typeof setTimeout> | undefined
    return Promise.race([
        dnsLookupPromise(hostname, { all: true, order: 'verbatim' }),
        new Promise<never>((_, reject) => {
            timer = setTimeout(() => reject(new SsrfBlockedError(`域名解析超时：${hostname}`, hostname)), timeoutMs)
        }),
    ]).finally(() => {
        if (timer) {
            clearTimeout(timer)
        }
    })
}

async function resolveHost(
    hostname: string,
    context: SsrfGuardContext,
): Promise<{ address: string, family: 4 | 6 }> {
    const host = normalizeHostname(hostname)
    if (!host) {
        throw new SsrfBlockedError('URL 主机不能为空')
    }
    if (context.guardEnabled && isMetadataHostname(host)) {
        throw new SsrfBlockedError('禁止访问云元数据地址', host)
    }
    if (context.guardEnabled && isLocalHostname(host) && !context.allowPrivateNetwork) {
        throw new SsrfBlockedError('禁止访问本地或内网地址', host)
    }
    if (isIP(host)) {
        const canonicalHost = canonicalizeAddress(host)
        if (checkIpWithFullContext(host, context)) {
            throw new SsrfBlockedError(`禁止访问内网地址：${host}`, host)
        }
        return {
            address: canonicalHost,
            family: isIP(canonicalHost) === 6 ? 6 : 4,
        }
    }
    let addresses: LookupAddress[]
    try {
        addresses = await lookupWithTimeout(host)
    } catch (error) {
        if (error instanceof SsrfBlockedError) {
            throw error
        }
        if (!context.guardEnabled) {
            throw new SsrfBlockedError(`域名解析失败：${host}`, host)
        }
        throw new SsrfBlockedError(`域名解析失败：${host}`, host)
    }
    if (!addresses?.length) {
        throw new SsrfBlockedError(`域名未解析到任何地址：${host}`, host)
    }
    if (context.guardEnabled) {
        const blocked = addresses.find((item) => checkIpWithFullContext(item.address, context))
        if (blocked) {
            throw new SsrfBlockedError(`禁止访问内网地址：${host} -> ${blocked.address}`, host)
        }
    }
    const chosen = addresses.find((item) => isIP(item.address) === 4) ?? addresses[0]!
    const address = canonicalizeAddress(normalizeHostname(chosen.address))
    return {
        address,
        family: isIP(address) === 6 ? 6 : 4,
    }
}

function checkIpWithFullContext(address: string, context: SsrfGuardContext): boolean {
    return isBlockedIpWithContext(address, context)
}

function getPort(url: URL, defaultPort: number): number {
    const port = Number(url.port || defaultPort)
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
        throw new SsrfBlockedError('URL 端口不合法')
    }
    return port
}

/** 解析并校验目标 URL，返回固定连接 IP（连接层使用固定 IP 防 DNS rebinding） */
export async function resolveOutboundTarget(
    rawUrl: string,
    options: SsrfGuardOptions = {},
): Promise<ResolvedTarget> {
    const url = parseHttpUrl(rawUrl)
    const context = getContext(options)
    const hostname = normalizeHostname(url.hostname)
    const { address, family } = await resolveHost(hostname, context)
    const port = getPort(url, url.protocol === 'https:' ? 443 : 80)
    return {
        url,
        hostname,
        port,
        address,
        family,
        protocol: url.protocol,
    }
}

/** 解析并校验代理 URL，返回固定代理连接 IP */
export async function resolveOutboundProxyTarget(
    rawProxyUrl: string,
    options: SsrfGuardOptions = {},
): Promise<ResolvedTarget> {
    const url = parseProxyUrl(rawProxyUrl)
    const context = getContext(options)
    const hostname = normalizeHostname(url.hostname)
    const { address, family } = await resolveHost(hostname, context)
    let defaultPort = 1080
    if (url.protocol === 'https:') {
        defaultPort = 443
    } else if (url.protocol === 'http:') {
        defaultPort = 80
    }
    const port = getPort(url, defaultPort)
    return {
        url,
        hostname,
        port,
        address,
        family,
        protocol: url.protocol,
    }
}

async function resolveAndAssertSafe(hostname: string, options: SsrfGuardOptions): Promise<void> {
    const context = getContext(options)
    if (!context.guardEnabled) {
        return
    }
    const host = normalizeHostname(hostname)
    if (isMetadataHostname(host)) {
        throw new SsrfBlockedError('禁止访问云元数据地址', host)
    }
    if (isLocalHostname(host) && !context.allowPrivateNetwork) {
        throw new SsrfBlockedError(`禁止访问本地或内网地址：${host}`, host)
    }
    if (isIP(host)) {
        if (checkIpWithFullContext(host, context)) {
            throw new SsrfBlockedError(`禁止访问内网地址：${host}`, host)
        }
        return
    }
    let addresses: LookupAddress[]
    try {
        addresses = await lookupWithTimeout(host)
    } catch (error) {
        if (error instanceof SsrfBlockedError) {
            throw error
        }
        throw new SsrfBlockedError(`域名解析失败：${host}`, host)
    }
    if (!addresses?.length) {
        throw new SsrfBlockedError(`域名未解析到任何地址：${host}`, host)
    }
    const blocked = addresses.find((item) => checkIpWithFullContext(item.address, context))
    if (blocked) {
        throw new SsrfBlockedError(`禁止访问内网地址：${host} -> ${blocked.address}`, host)
    }
}

/** 请求前校验 URL（协议/凭据/IP/可选 DNS 预检） */
export async function assertSafeUrl(rawUrl: string, options: AssertSafeUrlOptions = {}): Promise<URL> {
    const url = parseHttpUrl(rawUrl)
    const context = getContext(options)
    if (!context.guardEnabled) {
        return url
    }
    const host = normalizeHostname(url.hostname)
    if (isIP(host)) {
        if (checkIpWithFullContext(host, context)) {
            throw new SsrfBlockedError(`禁止访问内网地址：${host}`, host)
        }
        return url
    }
    if (isMetadataHostname(host)) {
        throw new SsrfBlockedError('禁止访问云元数据地址', host)
    }
    if (isLocalHostname(host) && !context.allowPrivateNetwork) {
        throw new SsrfBlockedError(`禁止访问本地或内网地址：${host}`, host)
    }
    if (options.resolve) {
        await resolveAndAssertSafe(host, options)
    }
    return url
}

/** 校验非 URL 形式的外部主机（如 SMTP 的 EMAIL_HOST），默认解析并检查全部结果 */
export async function assertSafeHostname(hostname: string, options: SsrfGuardOptions = {}): Promise<void> {
    const raw = String(hostname ?? '').trim()
    if (!raw || /\s/.test(raw) || raw.includes('/') || raw.includes('://')) {
        throw new SsrfBlockedError('无效的主机名')
    }
    const context = getContext(options)
    if (!context.guardEnabled) {
        return
    }
    const host = normalizeHostname(raw)
    if (isMetadataHostname(host)) {
        throw new SsrfBlockedError('禁止访问云元数据地址', host)
    }
    if (isLocalHostname(host) && !context.allowPrivateNetwork) {
        throw new SsrfBlockedError(`禁止访问本地或内网地址：${host}`, host)
    }
    if (isIP(host)) {
        if (checkIpWithFullContext(host, context)) {
            throw new SsrfBlockedError(`禁止访问内网地址：${host}`, host)
        }
        return
    }
    await resolveAndAssertSafe(host, options)
}

/** 同步校验 HTTP(S) URL（用于 DTO/配置校验；域名由连接/请求阶段校验） */
export function isSafeHttpUrl(rawUrl: string, options: SsrfGuardOptions = {}): boolean {
    try {
        const url = parseHttpUrl(rawUrl)
        const context = getContext(options)
        if (!context.guardEnabled) {
            return true
        }
        const host = normalizeHostname(url.hostname)
        if (isIP(host)) {
            return !checkIpWithFullContext(host, context)
        }
        if (isMetadataHostname(host)) {
            return false
        }
        if (isLocalHostname(host) && context.allowPrivateNetwork) {
            return true
        }
        // 单标签主机名（如 localhost、hass）几乎只可能是内网地址
        if (!host.includes('.') && !context.allowPrivateNetwork) {
            return false
        }
        return true
    } catch {
        return false
    }
}

/** 同步校验代理 URL（用于 DTO 校验；域名由请求阶段解析校验） */
export function isSafeProxyUrl(rawUrl: string, options: SsrfGuardOptions = {}): boolean {
    try {
        const url = parseProxyUrl(rawUrl)
        const context = getContext(options)
        if (!context.guardEnabled) {
            return true
        }
        const host = normalizeHostname(url.hostname)
        if (isIP(host)) {
            return !checkIpWithFullContext(host, context)
        }
        if (isMetadataHostname(host)) {
            return false
        }
        if (!host.includes('.') && !context.allowPrivateNetwork) {
            return false
        }
        return true
    } catch {
        return false
    }
}

/** 请求前校验代理 URL（协议/凭据/私网/元数据，可选 DNS 预检） */
export async function assertSafeProxyUrl(rawUrl: string, options: AssertSafeUrlOptions = {}): Promise<URL> {
    const url = parseProxyUrl(rawUrl)
    const context = getContext(options)
    if (!context.guardEnabled) {
        return url
    }
    const host = normalizeHostname(url.hostname)
    if (isIP(host)) {
        if (checkIpWithFullContext(host, context)) {
            throw new SsrfBlockedError(`禁止使用内网代理地址：${host}`, host)
        }
        return url
    }
    if (isMetadataHostname(host)) {
        throw new SsrfBlockedError('禁止使用云元数据代理地址', host)
    }
    if (isLocalHostname(host) && !context.allowPrivateNetwork) {
        throw new SsrfBlockedError(`禁止使用内网代理地址：${host}`, host)
    }
    if (options.resolve) {
        await resolveAndAssertSafe(host, options)
    }
    return url
}

export interface AssertSafeUrlsInValueOptions extends AssertSafeUrlOptions {
    /** 跳过的字段名（按字段名精确匹配，忽略大小写） */
    skipKeys?: string[]
    /** 最大嵌套深度；超限 fail-closed 拒绝 */
    maxDepth?: number
    /** 识别代理字段（其 URL 按代理策略校验） */
    proxyKeyMatcher?: (key: string) => boolean
}

async function assertSafeUrlsInternal(
    value: unknown,
    options: AssertSafeUrlsInValueOptions,
    depth: number,
    proxyContext: boolean,
): Promise<void> {
    if (depth > (options.maxDepth ?? 8)) {
        throw new SsrfBlockedError('配置嵌套层级过深，无法校验 URL 安全性')
    }
    if (typeof value === 'string') {
        const trimmed = value.trim()
        if (proxyContext) {
            if (/^(?:https?|socks5?):\/\//i.test(trimmed)) {
                await assertSafeProxyUrl(trimmed, options)
            }
            return
        }
        if (/^https?:\/\//i.test(trimmed)) {
            await assertSafeUrl(trimmed, options)
        } else if (/^socks5?:\/\//i.test(trimmed)) {
            await assertSafeProxyUrl(trimmed, options)
        }
        return
    }
    if (Array.isArray(value)) {
        for (const item of value) {
            await assertSafeUrlsInternal(item, options, depth + 1, proxyContext)
        }
        return
    }
    if (value && typeof value === 'object') {
        const skipKeys = new Set((options.skipKeys ?? []).map((key) => key.toLowerCase()))
        for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
            const normalizedKey = key.toLowerCase()
            if (skipKeys.has(normalizedKey)) {
                continue
            }
            const childProxy = proxyContext || Boolean(options.proxyKeyMatcher?.(key))
            await assertSafeUrlsInternal(item, options, depth + 1, childProxy)
        }
    }
}

/** 递归校验对象中所有 http/https/socks URL 字符串（用于交给第三方库发请求的配置） */
export async function assertSafeUrlsInValue(
    value: unknown,
    options: AssertSafeUrlsInValueOptions = {},
    depth = 0,
): Promise<void> {
    await assertSafeUrlsInternal(value, options, depth, false)
}

/** 创建带地址校验的 DNS lookup（供需要自行接管连接的场景使用） */
export function createSafeLookup(options: SsrfGuardOptions = {}): SafeLookupFunction {
    return (hostname, lookupOptions, callback) => {
        const context = getContext(options)
        const all = typeof lookupOptions === 'object' && Boolean(lookupOptions?.all)
        let family: number | undefined
        if (typeof lookupOptions === 'number') {
            family = lookupOptions
        } else if (typeof lookupOptions === 'object') {
            const rawFamily = lookupOptions?.family
            if (typeof rawFamily === 'number') {
                family = rawFamily
            } else if (rawFamily === 'IPv4') {
                family = 4
            } else if (rawFamily === 'IPv6') {
                family = 6
            }
        }
        const lookupParams: LookupOptions = {
            ...(typeof lookupOptions === 'object' ? lookupOptions : {}),
            all: true,
            order: 'verbatim',
        }
        dnsLookup(hostname, lookupParams, (error, addresses) => {
            if (error) {
                callback(error)
                return
            }
            const list: LookupAddress[] = Array.isArray(addresses) ? addresses : []
            if (!list.length) {
                callback(new SsrfBlockedError(`域名未解析到任何地址：${hostname}`, hostname))
                return
            }
            const filtered = family ? list.filter((item) => item.family === family) : list
            const candidates = filtered.length > 0 ? filtered : list
            if (context.guardEnabled) {
                const blocked = candidates.find((item) => checkIpWithFullContext(item.address, context))
                if (blocked) {
                    callback(new SsrfBlockedError(`禁止访问内网地址：${hostname} -> ${blocked.address}`, hostname))
                    return
                }
            }
            if (all) {
                callback(null, candidates)
                return
            }
            const first = candidates.find((item) => item.family === 4) ?? candidates[0]!
            callback(null, first.address, first.family)
        })
    }
}

interface SafeAgents {
    httpAgent: HttpAgent
    httpsAgent: HttpsAgent
}

let cachedDefaultAgents: SafeAgents | undefined

function buildSafeAgents(options: SsrfGuardOptions): SafeAgents {
    const lookup = createSafeLookup(options)
    return {
        httpAgent: new HttpAgent({ lookup } as unknown as ConstructorParameters<typeof HttpAgent>[0]),
        httpsAgent: new HttpsAgent({ lookup } as unknown as ConstructorParameters<typeof HttpsAgent>[0]),
    }
}

/** 创建带地址校验的 http/https Agent（SSRF 防护关闭时返回空对象） */
export function createSafeAgents(options?: SsrfGuardOptions): { httpAgent?: HttpAgent, httpsAgent?: HttpsAgent } {
    const context = getContext(options ?? {})
    if (!context.guardEnabled) {
        return {}
    }
    if (!options) {
        cachedDefaultAgents ??= buildSafeAgents({})
        return cachedDefaultAgents
    }
    return buildSafeAgents(options)
}
