import { BlockList, isIP } from 'node:net'
import type { H3Event } from 'h3'

/**
 * 客户端 IP 解析（防伪造 X-Forwarded-For）
 *
 * - 默认使用直连 socket 地址，忽略客户端传入的代理头；
 * - 仅当直连地址属于 `TRUSTED_PROXIES`（逗号分隔 IP/CIDR）时，才按从右到左跳过可信代理解析 X-Forwarded-For。
 */

interface TrustedProxyMatcher {
    blockList: BlockList
    raw: string
}

let cachedMatcher: TrustedProxyMatcher | null = null

function normalizeIp(address?: string | null): string | null {
    if (!address) {
        return null
    }
    let value = address.trim().toLowerCase()
    if (value.startsWith('[') && value.endsWith(']')) {
        value = value.slice(1, -1)
    }
    const zoneIndex = value.indexOf('%')
    if (zoneIndex >= 0) {
        value = value.slice(0, zoneIndex)
    }
    if (value.startsWith('::ffff:') && isIP(value.slice(7)) === 4) {
        value = value.slice(7)
    }
    return isIP(value) ? value : null
}

function getTrustedProxyMatcher(): TrustedProxyMatcher {
    const raw = process.env.TRUSTED_PROXIES?.trim() ?? ''
    if (cachedMatcher?.raw === raw) {
        return cachedMatcher
    }
    const blockList = new BlockList()
    for (const part of raw.split(',')) {
        const cidr = part.trim()
        if (!cidr) {
            continue
        }
        const [address, prefix] = cidr.split('/')
        const normalized = normalizeIp(address)
        const family = normalized ? isIP(normalized) : 0
        if (!normalized || !family) {
            continue
        }
        const type = family === 6 ? 'ipv6' : 'ipv4'
        if (prefix === undefined) {
            blockList.addAddress(normalized, type)
            continue
        }
        const prefixNumber = Number(prefix)
        const maxPrefix = family === 6 ? 128 : 32
        if (Number.isInteger(prefixNumber) && prefixNumber >= 0 && prefixNumber <= maxPrefix) {
            blockList.addSubnet(normalized, prefixNumber, type)
        }
    }
    cachedMatcher = { blockList, raw }
    return cachedMatcher
}

export function isTrustedProxy(address: string): boolean {
    const normalized = normalizeIp(address)
    if (!normalized) {
        return false
    }
    const family = isIP(normalized)
    if (!family) {
        return false
    }
    return getTrustedProxyMatcher().blockList.check(normalized, family === 6 ? 'ipv6' : 'ipv4')
}

/**
 * 从直连地址与转发头推导客户端 IP（纯函数，便于单测）
 */
export function resolveClientIpFromParts(
    remoteAddress: string | undefined | null,
    forwardedFor: string | string[] | undefined | null,
): string {
    const remote = normalizeIp(remoteAddress)
    if (!remote) {
        return 'unknown'
    }
    const rawForwarded = Array.isArray(forwardedFor) ? forwardedFor.join(',') : forwardedFor
    if (!rawForwarded || !isTrustedProxy(remote)) {
        return remote
    }
    const chain = rawForwarded.split(',').map((item) => normalizeIp(item)).filter((item): item is string => item !== null)
    for (let index = chain.length - 1; index >= 0; index--) {
        const candidate = chain[index]!
        if (!isTrustedProxy(candidate)) {
            return candidate
        }
    }
    return remote
}

type ClientIpEvent = Pick<H3Event, 'node'> & { _headers?: Headers }

function getInternalClientIpHeader(event: ClientIpEvent): string | null {
    const cached = event._headers?.get('x-rss-impact-client-ip')
    const raw = cached ?? event.node.req.headers['x-rss-impact-client-ip']
    const value = Array.isArray(raw) ? raw[0] : raw
    if (typeof value !== 'string') {
        return null
    }
    return normalizeIp(value.split(',')[0]?.trim())
}

/** 从 H3 event 解析可信客户端 IP */
export function getClientIp(event: ClientIpEvent): string {
    const remoteAddress = event.node.req.socket.remoteAddress
    // 服务端 SSR 内部 fetch 没有真实 socket 地址：仅此时沿用已由外层请求写入的内部可信头
    if (!normalizeIp(remoteAddress)) {
        const internal = getInternalClientIpHeader(event)
        if (internal) {
            return internal
        }
    }
    const header = event.node.req.headers['x-forwarded-for']
    return resolveClientIpFromParts(
        remoteAddress,
        typeof header === 'string' || Array.isArray(header) ? header : undefined,
    )
}

/**
 * 覆盖写入内部可信客户端 IP 请求头。
 * 部分前置中间件会触发 event.headers 缓存，因此需同时更新 node 头与已缓存的 Headers。
 */
export function setClientIpHeader(event: ClientIpEvent): string {
    const ip = getClientIp(event)
    event.node.req.headers['x-rss-impact-client-ip'] = ip
    if (event._headers && typeof event._headers.set === 'function') {
        event._headers.set('x-rss-impact-client-ip', ip)
    }
    return ip
}
