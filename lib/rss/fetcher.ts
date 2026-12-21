/**
 * HTTP 拉取层：支持直连、HTTP/HTTPS 代理、SOCKS/SOCKS5 代理（对齐旧版 proxy-config 复用能力）
 *
 * 代理实现说明（均为原生 node 实现，避免 agent-base / undici dispatcher 的运行时兼容问题）：
 * - http/https 代理：TCP 连接代理 → CONNECT 隧道 → （https 目标时）TLS 包装
 * - socks/socks5 代理：socks 包 SocksClient 完成握手 → （https 目标时）TLS 包装
 * - 隧道就绪后通过 http.request 的 createConnection 选项注入 socket，手动跟随重定向
 */

import { request as httpRequest } from 'node:http'
import { request as httpsRequest } from 'node:https'
import { connect as netConnect, type Socket } from 'node:net'
import { connect as tlsConnect, type ConnectionOptions } from 'node:tls'
import { SocksClient } from 'socks'
import { assertFetchableUrl } from './url-guard'

export interface FetchUrlOptions {
    /** 代理 URL（http/https/socks/socks5 前缀） */
    proxyUrl?: string | null
    /** 请求超时（毫秒），默认 60s */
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

/** 默认请求头 */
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
}

/**
 * 通过 HTTP 代理建立 CONNECT 隧道
 *
 * 代理 URL 为 https:// 时先对代理建立 TLS 连接（TLS 终结型代理），
 * 再在隧道上发送 CONNECT；http:// 代理走明文。
 *
 * @throws 代理拒绝连接或握手超时时抛出错误
 */
function connectViaHttpProxy(proxyUrl: string, host: string, port: number, timeoutMs: number): Promise<Socket> {
    const proxy = new URL(proxyUrl)
    const proxyPort = Number(proxy.port || (proxy.protocol === 'https:' ? 443 : 80))
    const rawSocket = netConnect({ host: proxy.hostname, port: proxyPort, timeout: timeoutMs })
    // TLS 终结型代理：握手完成后才触发 'connect'
    const socket = proxy.protocol === 'https:'
        ? tlsConnect({ socket: rawSocket, servername: proxy.hostname, timeout: timeoutMs })
        : rawSocket
    return new Promise((resolve, reject) => {
        socket.setTimeout(timeoutMs)
        socket.once('error', reject)
        socket.once('connect', () => {
            socket.write(`CONNECT ${host}:${port} HTTP/1.1\r\nHost: ${host}:${port}\r\n\r\n`)
        })
        let buffer = ''
        socket.on('data', function onData(chunk: Buffer) {
            buffer += chunk.toString('latin1')
            const headerEnd = buffer.indexOf('\r\n\r\n')
            if (headerEnd === -1) {
                return // 等待完整响应头
            }
            socket.removeListener('data', onData)
            const statusLine = buffer.split('\r\n')[0] ?? ''
            if (/^HTTP\/1\.[01]\s+200\b/.test(statusLine)) {
                socket.setTimeout(0)
                resolve(socket)
            } else {
                socket.destroy()
                reject(new Error(`HTTP 代理 CONNECT 失败：${statusLine}`))
            }
        })
    })
}

/** 解析 socks 代理 URL（socks 包 SocksClient 配置） */
function parseSocksProxyUrl(proxyUrl: string) {
    const url = new URL(proxyUrl)
    const proxy: {
        host: string
        port: number
        type: 5
        userId?: string
        password?: string
    } = {
        host: url.hostname,
        port: Number(url.port || 1080),
        type: 5,
    }
    if (url.username) {
        proxy.userId = decodeURIComponent(url.username)
    }
    if (url.password) {
        proxy.password = decodeURIComponent(url.password)
    }
    return proxy
}

/**
 * 为请求目标建立就绪 socket（含代理隧道与 TLS 包装）
 *
 * @returns 无代理时返回 null（http.request 原生直连）
 */
async function prepareSocket(url: string, proxyUrl: string | null | undefined, timeoutMs: number): Promise<Socket | null> {
    if (!proxyUrl) {
        return null
    }
    const target = new URL(url)
    const port = Number(target.port || (target.protocol === 'https:' ? 443 : 80))
    let socket: Socket
    if (isHttpProxyUrl(proxyUrl)) {
        socket = await connectViaHttpProxy(proxyUrl, target.hostname, port, timeoutMs)
    } else if (isSocksProxyUrl(proxyUrl)) {
        const result = await SocksClient.createConnection({
            proxy: parseSocksProxyUrl(proxyUrl),
            destination: { host: target.hostname, port },
            command: 'connect',
        })
        socket = result.socket
    } else {
        return null
    }
    if (target.protocol === 'https:') {
        const tlsOptions: ConnectionOptions = {
            socket,
            servername: target.hostname,
        }
        return tlsConnect(tlsOptions)
    }
    return socket
}

/**
 * 发起单次 HTTP 请求（不跟随重定向）
 */
function requestOnce(
    url: string,
    socket: Socket | null,
    headers: Record<string, string>,
    timeoutMs: number,
    maxBytes?: number,
): Promise<HttpResponse> {
    const target = new URL(url)
    const isHttps = target.protocol === 'https:'
    // 隧道已就绪（含 TLS 包装完成）时使用 http.request + createConnection 注入；
    // 直连时使用 https/http.request 原生连接
    let requestFn: typeof httpRequest = httpRequest
    if (!socket && isHttps) {
        requestFn = httpsRequest
    }
    return new Promise((resolve, reject) => {
        const options: Record<string, unknown> = {
            host: target.hostname,
            port: Number(target.port || (isHttps ? 443 : 80)),
            path: `${target.pathname}${target.search}`,
            method: 'GET',
            headers,
            timeout: timeoutMs,
        }
        if (socket) {
            options.createConnection = () => socket
        }
        const req = requestFn(options, (res) => {
            let body = ''
            let bytes = 0
            let settled = false
            res.setEncoding('utf-8')
            res.on('data', (chunk: string) => {
                bytes += Buffer.byteLength(chunk)
                if (maxBytes && bytes > maxBytes) {
                    if (!settled) {
                        settled = true
                        res.destroy()
                        req.destroy()
                        reject(new Error('响应内容超过大小限制'))
                    }
                    return
                }
                body += chunk
            })
            res.on('end', () => {
                if (settled) {
                    return
                }
                resolve({
                    status: res.statusCode ?? 0,
                    statusText: res.statusMessage ?? '',
                    text: body,
                    location: res.headers.location ?? null,
                })
            })
            // 响应流中断时避免 Promise 悬挂
            res.on('error', reject)
        })
        req.on('timeout', () => req.destroy(new Error(`请求超时（${timeoutMs}ms）`)))
        req.on('error', reject)
        req.end() // GET 请求无 body，必须显式结束才能发送
    })
}

/**
 * 拉取 URL 文本内容（RSS/XML/HTML）
 *
 * @throws 非 2xx 状态码、超时或响应为空时抛出错误
 */
export async function fetchUrl(url: string, options: FetchUrlOptions = {}): Promise<string> {
    const { proxyUrl, timeoutMs = DEFAULT_TIMEOUT_MS, headers, maxBytes } = options
    const baseHeaders = buildHeaders(headers)

    let currentUrl = url
    let redirects = 0
    for (;;) {
        await assertFetchableUrl(currentUrl)
        const socket = await prepareSocket(currentUrl, proxyUrl, timeoutMs)
        const response = await requestOnce(currentUrl, socket, baseHeaders, timeoutMs, maxBytes)
        socket?.destroy()
        if (isRedirectStatus(response.status) && response.location && redirects < MAX_REDIRECTS) {
            redirects++
            currentUrl = new URL(response.location, currentUrl).toString()
            continue
        }
        if (response.status < 200 || response.status >= 300) {
            throw new Error(`拉取 ${currentUrl} 失败：HTTP ${response.status} ${response.statusText}`)
        }
        if (!response.text) {
            throw new Error(`拉取 ${currentUrl} 失败：响应内容为空`)
        }
        return response.text
    }
}
