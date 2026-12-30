/**
 * HTTP 拉取层：支持直连、HTTP/HTTPS 代理、SOCKS/SOCKS5 代理（对齐旧版 proxy-config 复用能力）
 *
 * 安全约束：
 * - 每一跳目标 URL 与代理 URL 都经 URL 守卫解析并固定连接 IP，避免 DNS rebinding（TOCTOU）
 * - 代理仅允许 http/https/socks/socks5 且默认拒绝私网/元数据目标与内嵌凭据
 * - 全流程受总超时约束，并支持响应体字节上限
 */
import { request as httpRequest } from 'node:http'
import { request as httpsRequest } from 'node:https'
import { connect as netConnect, type Socket } from 'node:net'
import { connect as tlsConnect, type ConnectionOptions } from 'node:tls'
import type { LookupAddress, LookupOptions } from 'node:dns'
import { SocksClient } from 'socks'
import { resolveFetchableUrl, resolveProxyUrl, type ResolvedTarget } from './url-guard'

export interface FetchUrlOptions {
    /** 代理 URL（http/https/socks/socks5 前缀） */
    proxyUrl?: string | null
    /** 请求超时（毫秒），默认 60s（全流程总时限） */
    timeoutMs?: number
    /** 附加请求头 */
    headers?: Record<string, string>
    /** 响应体字节上限（超出立即中止） */
    maxBytes?: number
}

const DEFAULT_TIMEOUT_MS = 60 * 1000

/** 重定向上限（对齐旧版与浏览器默认行为） */
const MAX_REDIRECTS = 5

const DEFAULT_USER_AGENT = 'rss-impact-next/0.1 (+https://github.com/CaoMeiYouRen/rss-impact-next)'

const DEFAULT_ACCEPT = 'application/rss+xml, application/atom+xml, application/xml;q=0.9, text/xml;q=0.9, text/html;q=0.8, */*;q=0.5'

/** 是否 http/https 代理 */
export function isHttpProxyUrl(proxyUrl: string): boolean {
    return /^https?:\/\//.test(proxyUrl)
}

/** 是否 socks/socks5 代理 */
export function isSocksProxyUrl(proxyUrl: string): boolean {
    return /^socks5?:\/\//.test(proxyUrl)
}

function buildHeaders(headers?: Record<string, string>): Record<string, string> {
    return {
        'user-agent': DEFAULT_USER_AGENT,
        accept: DEFAULT_ACCEPT,
        ...headers,
    }
}

function isRedirectStatus(status: number): boolean {
    return status === 301 || status === 302 || status === 303 || status === 307 || status === 308
}

interface HttpResponse {
    status: number
    statusText: string
    text: string
    location?: string | null
    retryAfter?: string | null
}

/** 非 2xx HTTP 响应错误（保留状态码与 Retry-After 供上层退避） */
export class FetchHttpError extends Error {
    readonly status: number
    readonly retryAfterMs?: number

    constructor(status: number, statusText: string, retryAfterMs?: number) {
        super(`拉取失败：HTTP ${status} ${statusText}`)
        this.name = 'FetchHttpError'
        this.status = status
        this.retryAfterMs = retryAfterMs
    }
}

function firstHeaderValue(value: string | string[] | undefined): string | null {
    if (typeof value === 'string') {
        return value
    }
    if (Array.isArray(value)) {
        return value[0] ?? null
    }
    return null
}

/** 解析 Retry-After（秒数或 HTTP 日期）为毫秒；无法解析返回 undefined */
export function parseRetryAfterMs(value: string | null | undefined, now: number = Date.now()): number | undefined {
    if (!value) {
        return undefined
    }
    const trimmed = value.trim()
    if (!trimmed) {
        return undefined
    }
    if (/^\d+$/u.test(trimmed)) {
        const seconds = Number(trimmed)
        return Number.isSafeInteger(seconds) && seconds >= 0 && seconds <= Math.floor(Number.MAX_SAFE_INTEGER / 1000)
            ? seconds * 1000
            : undefined
    }
    if (!/[A-Za-z]/u.test(trimmed)) {
        return undefined
    }
    const timestamp = Date.parse(trimmed)
    if (Number.isNaN(timestamp)) {
        return undefined
    }
    return Math.max(0, timestamp - now)
}

function timeoutError(): Error {
    return new Error('请求超时')
}

function remainingTime(deadline: number): number {
    const remaining = deadline - Date.now()
    if (remaining <= 0) {
        throw timeoutError()
    }
    return remaining
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
    if (ms <= 0) {
        return Promise.reject(timeoutError())
    }
    let timer: ReturnType<typeof setTimeout> | undefined
    return new Promise<T>((resolve, reject) => {
        timer = setTimeout(() => reject(timeoutError()), ms)
        promise.then(
            (value) => {
                if (timer) {
                    clearTimeout(timer)
                }
                resolve(value)
            },
            (error: unknown) => {
                if (timer) {
                    clearTimeout(timer)
                }
                reject(error instanceof Error ? error : new Error(String(error)))
            },
        )
    })
}

function formatHostForAuthority(target: ResolvedTarget): string {
    const host = target.family === 6 ? `[${target.address}]` : target.address
    return `${host}:${target.port}`
}

/**
 * 通过 HTTP 代理建立 CONNECT 隧道
 *
 * 代理 URL 为 https:// 时先对代理建立 TLS 连接并等待 secureConnect，
 * 再在隧道上发送 CONNECT；代理主机连接地址使用已校验并固定的 IP。
 */
function connectViaHttpProxy(proxy: ResolvedTarget, target: ResolvedTarget, timeoutMs: number): Promise<Socket> {
    const rawSocket = netConnect({ host: proxy.address, port: proxy.port, timeout: timeoutMs })
    const socket = proxy.protocol === 'https:'
        ? tlsConnect({
            socket: rawSocket,
            servername: proxy.hostname,
            timeout: timeoutMs,
        })
        : rawSocket
    const readyEvent = proxy.protocol === 'https:' ? 'secureConnect' : 'connect'
    const connectPromise = new Promise<Socket>((resolve, reject) => {
        let settled = false
        let timer: ReturnType<typeof setTimeout> | undefined
        const cleanup = () => {
            if (timer) {
                clearTimeout(timer)
                timer = undefined
            }
        }
        const fail = (error: Error) => {
            if (settled) {
                return
            }
            settled = true
            cleanup()
            socket.removeAllListeners('error')
            socket.removeAllListeners('timeout')
            socket.destroy()
            reject(error)
        }
        timer = setTimeout(() => fail(timeoutError()), timeoutMs)
        socket.once('error', fail)
        socket.once('timeout', () => fail(timeoutError()))
        socket.once(readyEvent, () => {
            socket.removeAllListeners('error')
            socket.removeAllListeners('timeout')
            const authority = formatHostForAuthority(target)
            socket.write(`CONNECT ${authority} HTTP/1.1\r\nHost: ${authority}\r\n\r\n`)
            let buffer = ''
            const onTimeout = () => fail(timeoutError())
            socket.once('error', fail)
            socket.once('timeout', onTimeout)
            socket.on('data', function onData(chunk: Buffer) {
                buffer += chunk.toString('latin1')
                const headerEnd = buffer.indexOf('\r\n\r\n')
                if (headerEnd === -1) {
                    if (buffer.length > 16 * 1024) {
                        socket.removeListener('data', onData)
                        fail(new Error('代理响应头过大'))
                    }
                    return
                }
                socket.removeListener('data', onData)
                const statusLine = buffer.split('\r\n')[0] ?? ''
                if (/^HTTP\/1\.[01]\s+200\b/.test(statusLine)) {
                    if (settled) {
                        return
                    }
                    settled = true
                    cleanup()
                    socket.removeListener('error', fail)
                    socket.removeListener('timeout', onTimeout)
                    socket.setTimeout(0)
                    resolve(socket)
                } else {
                    fail(new Error(`HTTP 代理 CONNECT 失败：${statusLine}`))
                }
            })
        })
    })
    return connectPromise.catch((error: unknown) => {
        socket.destroy()
        throw error instanceof Error ? error : new Error(String(error))
    })
}

/** 解析 socks 代理连接参数（无内嵌凭据，主机使用固定 IP） */
function parseSocksProxyTarget(proxy: ResolvedTarget) {
    return {
        host: proxy.address,
        port: proxy.port,
        type: 5 as const,
    }
}

function connectViaSocksProxy(proxy: ResolvedTarget, target: ResolvedTarget, timeoutMs: number): Promise<Socket> {
    let timer: ReturnType<typeof setTimeout> | undefined
    let timedOut = false
    const connection = SocksClient.createConnection({
        proxy: parseSocksProxyTarget(proxy),
        destination: { host: target.address, port: target.port },
        command: 'connect',
    }).then((result) => {
        if (timedOut) {
            result.socket.destroy()
            throw timeoutError()
        }
        return result.socket
    })
    return new Promise<Socket>((resolve, reject) => {
        timer = setTimeout(() => {
            timedOut = true
            reject(timeoutError())
        }, timeoutMs)
        connection.then((socket) => {
            if (timer) {
                clearTimeout(timer)
            }
            resolve(socket)
        }, (error: unknown) => {
            if (timer) {
                clearTimeout(timer)
            }
            reject(error instanceof Error ? error : new Error(String(error)))
        })
    })
}

function wrapTls(socket: Socket, hostname: string, timeoutMs: number): Promise<Socket> {
    const tlsOptions: ConnectionOptions = {
        socket,
        servername: hostname,
        timeout: timeoutMs,
    }
    const tlsSocket = tlsConnect(tlsOptions)
    return withTimeout(new Promise<Socket>((resolve, reject) => {
        tlsSocket.once('secureConnect', () => {
            tlsSocket.setTimeout(0)
            resolve(tlsSocket)
        })
        tlsSocket.once('error', reject)
    }), timeoutMs).catch((error: unknown) => {
        tlsSocket.destroy()
        throw error
    })
}

/**
 * 为请求目标建立就绪 socket（含代理隧道与 TLS 包装）
 *
 * @returns 无代理且非隧道模式时返回 null（由 requestOnce 使用固定 IP 直连）
 */
async function prepareSocket(target: ResolvedTarget, proxy: ResolvedTarget | null, timeoutMs: number): Promise<Socket | null> {
    if (!proxy) {
        return null
    }
    let socket: Socket
    if (proxy.protocol === 'http:' || proxy.protocol === 'https:') {
        socket = await connectViaHttpProxy(proxy, target, timeoutMs)
    } else {
        socket = await connectViaSocksProxy(proxy, target, timeoutMs)
    }
    if (target.protocol === 'https:') {
        return wrapTls(socket, target.hostname, timeoutMs)
    }
    return socket
}

type PinnedLookupCallback = (error: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void

function createPinnedLookup(target: ResolvedTarget) {
    return (_hostname: string, options: LookupOptions | number, callback: PinnedLookupCallback): void => {
        if (typeof options === 'object' && options?.all) {
            callback(null, [{ address: target.address, family: target.family }])
            return
        }
        callback(null, target.address, target.family)
    }
}

/**
 * 发起单次 HTTP 请求（不跟随重定向；直连时通过固定 IP lookup 防 DNS rebinding）
 */
function requestOnce(
    target: ResolvedTarget,
    socket: Socket | null,
    headers: Record<string, string>,
    timeoutMs: number,
    maxBytes?: number,
): Promise<HttpResponse> {
    const isHttps = target.protocol === 'https:'
    const requestFn = isHttps ? httpsRequest : httpRequest
    const signal = AbortSignal.timeout(timeoutMs)
    return new Promise((resolve, reject) => {
        let settled = false
        const finish = (error: Error | null, response?: HttpResponse) => {
            if (settled) {
                return
            }
            settled = true
            if (error) {
                reject(error)
            } else if (response) {
                resolve(response)
            }
        }
        const options: Record<string, unknown> = {
            host: target.hostname,
            port: target.port,
            path: `${target.url.pathname}${target.url.search}`,
            method: 'GET',
            headers,
            timeout: timeoutMs,
            signal,
        }
        if (socket) {
            options.createConnection = () => socket
        } else {
            options.lookup = createPinnedLookup(target)
        }
        const req = requestFn(options, (res) => {
            let body = ''
            let bytes = 0
            res.setEncoding('utf-8')
            res.on('data', (chunk: string) => {
                bytes += Buffer.byteLength(chunk)
                if (maxBytes && bytes > maxBytes) {
                    finish(new Error('响应内容超过大小限制'))
                    res.destroy()
                    req.destroy()
                    return
                }
                body += chunk
            })
            res.on('end', () => {
                finish(null, {
                    status: res.statusCode ?? 0,
                    statusText: res.statusMessage ?? '',
                    text: body,
                    location: res.headers.location ?? null,
                    retryAfter: firstHeaderValue(res.headers['retry-after']),
                })
            })
            res.on('aborted', () => finish(new Error('响应中断或超时')))
            res.on('error', (error) => finish(error))
        })
        req.on('timeout', () => {
            req.destroy()
            finish(timeoutError())
        })
        req.on('error', (error) => {
            if (error.name === 'TimeoutError' || error.name === 'AbortError') {
                finish(timeoutError())
                return
            }
            finish(error)
        })
        req.end()
    })
}

/**
 * 拉取 URL 文本内容（RSS/XML/HTML）
 *
 * @throws 非 2xx 状态码、超时、超过大小上限或响应为空时抛出错误
 */
export async function fetchUrl(url: string, options: FetchUrlOptions = {}): Promise<string> {
    const { proxyUrl, timeoutMs = DEFAULT_TIMEOUT_MS, headers, maxBytes } = options
    if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
        throw new Error('请求超时时间无效')
    }
    const baseHeaders = buildHeaders(headers)
    const deadline = Date.now() + timeoutMs
    const proxy = proxyUrl ? await withTimeout(resolveProxyUrl(proxyUrl), timeoutMs) : null

    let currentUrl = url
    let redirects = 0
    for (;;) {
        const remaining = remainingTime(deadline)
        const target = await withTimeout(resolveFetchableUrl(currentUrl), remaining)
        const socket = await prepareSocket(target, proxy, remainingTime(deadline))
        let response: HttpResponse
        try {
            response = await requestOnce(target, socket, baseHeaders, remainingTime(deadline), maxBytes)
        } finally {
            socket?.destroy()
        }
        if (isRedirectStatus(response.status) && response.location && redirects < MAX_REDIRECTS) {
            redirects++
            currentUrl = new URL(response.location, target.url.toString()).toString()
            continue
        }
        if (response.status < 200 || response.status >= 300) {
            throw new FetchHttpError(response.status, response.statusText, parseRetryAfterMs(response.retryAfter))
        }
        if (!response.text) {
            throw new Error('拉取失败：响应内容为空')
        }
        return response.text
    }
}
