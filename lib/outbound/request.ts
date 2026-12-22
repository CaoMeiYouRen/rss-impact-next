/**
 * 共享出站 HTTP 请求层（供 Hook 通知/Webhook/下载/AI 等复用）
 *
 * 能力：任意方法、查询参数、JSON/文本请求体、自定义请求头、总超时、
 * HTTP/HTTPS/SOCKS5 代理、逐跳重定向校验、响应体大小上限、流式响应预留。
 *
 * 安全约束：
 * - 每一跳目标 URL 与代理 URL 都经 outbound url-guard 解析并固定连接 IP（防 DNS rebinding / TOCTOU）
 * - 重定向逐跳重新校验，并遵循方法转换与跨站凭据剥离规则
 * - 默认不解压 Brotli 之外的未知编码；只声明 gzip/deflate，同时兼容服务端返回 br 的兜底解压
 * - 错误信息不包含请求头/请求体/配置对象，避免 Authorization 等凭据落入日志
 */
import { request as httpRequest, type ClientRequest, type IncomingHttpHeaders, type IncomingMessage } from 'node:http'
import { request as httpsRequest } from 'node:https'
import { connect as netConnect, isIP, type Socket } from 'node:net'
import { connect as tlsConnect, type ConnectionOptions } from 'node:tls'
import type { LookupAddress, LookupOptions } from 'node:dns'
import { Transform, type TransformCallback } from 'node:stream'
import { brotliDecompress, gunzip, inflate } from 'node:zlib'
import { SocksClient } from 'socks'
import {
    resolveOutboundProxyTarget,
    resolveOutboundTarget,
    SsrfBlockedError,
    type ResolvedTarget,
    type SsrfGuardOptions,
} from './url-guard'

function mapZlibError(error: unknown): Error {
    if (error && typeof error === 'object' && (error as { code?: unknown }).code === 'ERR_BUFFER_TOO_LARGE') {
        return new OutboundRequestError('响应内容超过大小限制')
    }
    return toSafeError(error)
}

function decompressLimited(
    decompress: (buffer: Buffer, options: { maxOutputLength?: number }, callback: (error: Error | null, result: Buffer) => void) => void,
    buffer: Buffer,
    maxOutputLength?: number,
): Promise<Buffer> {
    return new Promise<Buffer>((resolve, reject) => {
        const callback = (error: Error | null, result: Buffer) => {
            if (error) {
                reject(mapZlibError(error))
                return
            }
            resolve(result)
        }
        if (maxOutputLength !== undefined) {
            decompress(buffer, { maxOutputLength }, callback)
        } else {
            decompress(buffer, {}, callback)
        }
    })
}

function gunzipLimited(buffer: Buffer, maxOutputLength?: number): Promise<Buffer> {
    return decompressLimited((data, options, callback) => {
        gunzip(data, options, callback)
    }, buffer, maxOutputLength)
}

function inflateLimited(buffer: Buffer, maxOutputLength?: number): Promise<Buffer> {
    return decompressLimited((data, options, callback) => {
        inflate(data, options, callback)
    }, buffer, maxOutputLength)
}

function brotliLimited(buffer: Buffer, maxOutputLength?: number): Promise<Buffer> {
    return decompressLimited((data, options, callback) => {
        brotliDecompress(data, options, callback)
    }, buffer, maxOutputLength)
}

export type OutboundResponseType = 'text' | 'json' | 'buffer' | 'stream' | 'auto'

export type OutboundHeaderValue = string | number | boolean | string[] | readonly string[] | null | undefined

export type OutboundHeaders = Record<string, OutboundHeaderValue>

export interface OutboundRequestOptions extends SsrfGuardOptions {
    url: string
    method?: string
    headers?: OutboundHeaders
    query?: Record<string, unknown>
    /** 请求体：对象/数组按 JSON 发送，字符串/Buffer 原样发送 */
    data?: unknown
    /** 总超时（毫秒，覆盖 DNS、连接、重定向与响应读取），默认 60s */
    timeoutMs?: number
    /** 代理 URL（http/https/socks/socks5，无内嵌凭据） */
    proxyUrl?: string | null
    /** 响应体字节上限（流式响应时作为流限制），非流式默认 5 MiB */
    maxResponseBytes?: number
    /** 重定向次数上限，默认 21 */
    maxRedirects?: number
    /** 非 2xx 是否抛出 OutboundHttpError，默认 true */
    throwOnHttpError?: boolean
    /** 响应解析方式，默认 auto（JSON Content-Type 解析为 JSON，其余文本） */
    responseType?: OutboundResponseType
    /** 附加取消信号 */
    signal?: AbortSignal
}

export interface OutboundResponse<T = unknown> {
    status: number
    statusText: string
    headers: IncomingHttpHeaders
    data: T
    /** 最终请求 URL（重定向后） */
    url: string
}

export class OutboundRequestError extends Error {
    readonly code?: string

    constructor(message: string, code?: string, cause?: unknown) {
        super(message, cause === undefined ? undefined : { cause })
        this.name = 'OutboundRequestError'
        this.code = code
    }
}

export class OutboundTimeoutError extends OutboundRequestError {
    constructor() {
        super('请求超时', 'ETIMEDOUT')
        this.name = 'OutboundTimeoutError'
    }
}

export class OutboundHttpError extends OutboundRequestError {
    readonly status: number
    readonly statusText: string
    readonly headers: IncomingHttpHeaders
    readonly data: unknown
    readonly response: { status: number, statusText: string, headers: IncomingHttpHeaders, data: unknown }

    constructor(response: { status: number, statusText: string, headers: IncomingHttpHeaders, data: unknown }) {
        super(`请求失败：HTTP ${response.status}${response.statusText ? ` ${response.statusText}` : ''}`)
        this.name = 'OutboundHttpError'
        this.status = response.status
        this.statusText = response.statusText
        this.headers = response.headers
        this.data = response.data
        this.response = {
            status: response.status,
            statusText: response.statusText,
            headers: response.headers,
            data: response.data,
        }
    }
}

const DEFAULT_TIMEOUT_MS = 60 * 1000
const DEFAULT_MAX_REDIRECTS = 21
const DEFAULT_MAX_RESPONSE_BYTES = 5 * 1024 * 1024
const DEFAULT_USER_AGENT = 'rss-impact-next/0.1 (+https://github.com/CaoMeiYouRen/rss-impact-next)'

const REDIRECT_STATUS_CODES = new Set([301, 302, 303, 307, 308])
const CONFIDENTIAL_HEADER_PATTERN = /^(?:(?:proxy-)?authorization|cookie)$/i

function isRedirectStatus(status: number): boolean {
    return REDIRECT_STATUS_CODES.has(status)
}

function timeoutError(): OutboundTimeoutError {
    return new OutboundTimeoutError()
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
                reject(error instanceof Error ? error : new OutboundRequestError(String(error)))
            },
        )
    })
}

function toSafeError(error: unknown): Error {
    if (error instanceof Error) {
        return error
    }
    return new OutboundRequestError(String(error))
}

/** 合并 URL 查询参数（已有同名参数会被替换；数组追加多值） */
export function mergeUrlQuery(rawUrl: string, query?: Record<string, unknown>): string {
    const url = new URL(rawUrl)
    if (!query) {
        return url.toString()
    }
    for (const [key, value] of Object.entries(query)) {
        if (value === undefined || value === null) {
            continue
        }
        url.searchParams.delete(key)
        const values = Array.isArray(value) ? value : [value]
        for (const item of values) {
            if (item === undefined || item === null) {
                continue
            }
            url.searchParams.append(key, typeof item === 'object' ? JSON.stringify(item) : String(item))
        }
    }
    return url.toString()
}

function normalizeHeaders(headers?: OutboundHeaders): Record<string, string> {
    const result: Record<string, string> = {}
    if (!headers) {
        return result
    }
    for (const [key, value] of Object.entries(headers)) {
        if (value === undefined || value === null) {
            continue
        }
        if (Array.isArray(value)) {
            result[key] = value.map((item) => String(item)).join(', ')
        } else {
            result[key] = String(value)
        }
    }
    return result
}

function hasHeader(headers: Record<string, string>, name: string): boolean {
    const target = name.toLowerCase()
    return Object.keys(headers).some((key) => key.toLowerCase() === target)
}

function removeMatchingHeaders(headers: Record<string, string>, pattern: RegExp): void {
    for (const key of Object.keys(headers)) {
        if (pattern.test(key)) {
            delete headers[key]
        }
    }
}

function buildRedirectRequest(request: {
    currentUrl: string
    nextUrl: string
    method: string
    data: unknown
    headers: Record<string, string>
}, statusCode: number): { method: string, data: unknown, headers: Record<string, string> } {
    const { currentUrl, nextUrl, method, data, headers } = request
    const nextHeaders = { ...headers }
    let nextMethod = method
    let nextData = data
    // RFC7231 §6.4：301/302 的 POST 与 303 的非 GET/HEAD 请求改为 GET 并移除请求体相关头
    if (
        ((statusCode === 301 || statusCode === 302) && method === 'POST')
        || (statusCode === 303 && !/^(?:GET|HEAD)$/i.test(method))
    ) {
        nextMethod = 'GET'
        nextData = undefined
        removeMatchingHeaders(nextHeaders, /^content-/i)
    }
    // 重定向后由 Node 重新生成 Host
    removeMatchingHeaders(nextHeaders, /^host$/i)
    const current = new URL(currentUrl)
    const next = new URL(nextUrl)
    // 仅同源（协议 + 主机名 + 端口完全一致）重定向保留敏感凭证头，跨域/子域/协议升级一律剥离
    const keepCredentials = current.origin === next.origin
    if (!keepCredentials) {
        removeMatchingHeaders(nextHeaders, CONFIDENTIAL_HEADER_PATTERN)
    }
    return {
        method: nextMethod,
        data: nextData,
        headers: nextHeaders,
    }
}

function formatHostForAuthority(target: ResolvedTarget): string {
    const host = target.family === 6 ? `[${target.address}]` : target.address
    return `${host}:${target.port}`
}

/** 通过 HTTP 代理建立 CONNECT 隧道 */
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
    return new Promise<Socket>((resolve, reject) => {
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
            let buffer = Buffer.alloc(0)
            const onTimeout = () => fail(timeoutError())
            socket.once('error', fail)
            socket.once('timeout', onTimeout)
            socket.on('data', function onData(chunk: Buffer) {
                buffer = Buffer.concat([buffer, chunk])
                const headerEnd = buffer.indexOf('\r\n\r\n')
                if (headerEnd === -1) {
                    if (buffer.length > 16 * 1024) {
                        socket.removeListener('data', onData)
                        fail(new OutboundRequestError('代理响应头过大'))
                    }
                    return
                }
                socket.removeListener('data', onData)
                const statusLine = buffer.subarray(0, headerEnd).toString('latin1').split('\r\n')[0] ?? ''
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
                    fail(new OutboundRequestError(`HTTP 代理 CONNECT 失败：${statusLine}`))
                }
            })
        })
    }).catch((error: unknown) => {
        socket.destroy()
        throw toSafeError(error)
    })
}

function connectViaSocksProxy(proxy: ResolvedTarget, target: ResolvedTarget, timeoutMs: number): Promise<Socket> {
    let timer: ReturnType<typeof setTimeout> | undefined
    let timedOut = false
    const connection = SocksClient.createConnection({
        proxy: {
            host: proxy.address,
            port: proxy.port,
            type: 5 as const,
        },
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
            reject(toSafeError(error))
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
        throw toSafeError(error)
    })
}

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

function isTimeoutLikeError(error: unknown): boolean {
    if (!(error instanceof Error)) {
        return false
    }
    return error.name === 'TimeoutError'
        || error.name === 'AbortError'
        || error.name === 'OutboundTimeoutError'
        || (error as NodeJS.ErrnoException).code === 'ABORT_ERR'
        || (error as NodeJS.ErrnoException).code === 'ETIMEDOUT'
}

function mapRequestError(error: unknown): Error {
    if (error instanceof SsrfBlockedError || error instanceof OutboundRequestError) {
        return error
    }
    if (isTimeoutLikeError(error)) {
        return timeoutError()
    }
    const mapped = toSafeError(error)
    if (error instanceof Error && (error as NodeJS.ErrnoException).code) {
        return new OutboundRequestError(error.message, (error as NodeJS.ErrnoException).code, error)
    }
    return mapped
}

interface RawResponse {
    status: number
    statusText: string
    headers: IncomingHttpHeaders
    location?: string | null
    data?: Buffer | Transform
    isRedirect?: boolean
}

function createOutputStream(
    source: IncomingMessage,
    request: ClientRequest,
    maxBytes?: number,
): Transform {
    let totalBytes = 0
    let failure: Error | null = null
    const fail = (error: Error) => {
        if (failure) {
            return
        }
        failure = error
        if (!transform.destroyed) {
            transform.destroy(error)
        }
    }
    const transform = new Transform({
        transform(chunk: Buffer, _encoding: BufferEncoding, callback: TransformCallback) {
            totalBytes += chunk.length
            if (maxBytes !== undefined && totalBytes > maxBytes) {
                const error = new OutboundRequestError('响应内容超过大小限制')
                failure = error
                source.unpipe(transform)
                callback(error)
                source.destroy()
                request.destroy()
                return
            }
            callback(null, chunk)
        },
    })
    source.on('error', (error) => {
        fail(mapRequestError(error))
    })
    source.on('aborted', () => {
        fail(new OutboundRequestError('响应中断或超时'))
    })
    // 防止流在调用方挂载错误监听前失败导致未捕获 error 事件
    transform.on('error', () => { /* 消费者通过 stream error / async iterator 捕获 */ })
    source.pipe(transform)
    return transform
}

interface RequestOnceParams {
    target: ResolvedTarget
    socket: Socket | null
    method: string
    headers: Record<string, string>
    data: unknown
    timeoutMs: number
    maxResponseBytes: number | undefined
    responseType: OutboundResponseType
    externalSignal?: AbortSignal
}

function requestOnce(params: RequestOnceParams): Promise<RawResponse> {
    const { target, socket, method, headers, data, timeoutMs, maxResponseBytes, responseType, externalSignal } = params
    const isHttps = target.protocol === 'https:'
    const requestFn = isHttps ? httpsRequest : httpRequest
    const controller = new AbortController()
    const timeoutSignal = AbortSignal.timeout(timeoutMs)
    const onAbort = () => controller.abort()
    timeoutSignal.addEventListener('abort', onAbort, { once: true })
    externalSignal?.addEventListener('abort', onAbort, { once: true })
    const signal = controller.signal

    const body = serializeRequestBody(data, headers)
    const requestHeaders: Record<string, string> = {
        'user-agent': DEFAULT_USER_AGENT,
        'accept-encoding': responseType === 'stream' ? 'identity' : 'gzip, deflate',
        ...headers,
    }

    return new Promise<RawResponse>((resolve, reject) => {
        let settled = false
        const finish = (error: Error | null, response?: RawResponse) => {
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
            method,
            headers: requestHeaders,
            timeout: timeoutMs,
            signal,
            agent: false,
        }
        if (socket) {
            options.createConnection = () => socket
        } else {
            options.lookup = createPinnedLookup(target)
        }
        if (isHttps && isIP(target.hostname) === 0) {
            options.servername = target.hostname
        }
        let req: ClientRequest
        try {
            req = requestFn(options, (res: IncomingMessage) => {
                const status = res.statusCode ?? 0
                const statusText = res.statusMessage ?? ''
                const locationHeader: unknown = res.headers.location
                let location: string | undefined
                if (Array.isArray(locationHeader)) {
                    location = typeof locationHeader[0] === 'string' ? locationHeader[0] : undefined
                } else if (typeof locationHeader === 'string') {
                    location = locationHeader
                }
                if (isRedirectStatus(status) && location) {
                    res.resume()
                    res.destroy()
                    finish(null, {
                        status,
                        statusText,
                        headers: res.headers,
                        location,
                        isRedirect: true,
                    })
                    return
                }
                if (responseType === 'stream') {
                    if (settled) {
                        res.destroy()
                        return
                    }
                    settled = true
                    const stream = createOutputStream(res, req, maxResponseBytes)
                    resolve({
                        status,
                        statusText,
                        headers: res.headers,
                        data: stream,
                    })
                    return
                }
                const chunks: Buffer[] = []
                let totalBytes = 0
                res.on('data', (chunk: Buffer) => {
                    totalBytes += chunk.length
                    if (maxResponseBytes !== undefined && totalBytes > maxResponseBytes) {
                        finish(new OutboundRequestError('响应内容超过大小限制'))
                        res.destroy()
                        req.destroy()
                        return
                    }
                    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
                })
                res.on('end', () => {
                    finish(null, {
                        status,
                        statusText,
                        headers: res.headers,
                        data: Buffer.concat(chunks),
                    })
                })
                res.on('aborted', () => finish(new OutboundRequestError('响应中断或超时')))
                res.on('error', (error) => finish(mapRequestError(error)))
            })
        } catch (error) {
            finish(mapRequestError(error))
            return
        }
        req.on('timeout', () => {
            req.destroy()
            finish(timeoutError())
        })
        req.on('error', (error) => {
            if (error instanceof SsrfBlockedError) {
                finish(error)
                return
            }
            finish(mapRequestError(error))
        })
        if (body !== undefined) {
            req.end(body)
        } else {
            req.end()
        }
    })
}

function serializeRequestBody(data: unknown, headers: Record<string, string>): string | Buffer | undefined {
    if (data === undefined || data === null) {
        return undefined
    }
    if (typeof data === 'string') {
        return data
    }
    if (Buffer.isBuffer(data)) {
        return data
    }
    if (data instanceof Uint8Array) {
        return Buffer.from(data)
    }
    if (!hasHeader(headers, 'content-type')) {
        headers['content-type'] = 'application/json'
    }
    return JSON.stringify(data)
}

function decodeBuffer(buffer: Buffer, headers: IncomingHttpHeaders, maxOutputLength?: number): Promise<Buffer> {
    const encoding = String(headers['content-encoding'] ?? '').trim().toLowerCase()
    if (!encoding || encoding === 'identity') {
        return Promise.resolve(buffer)
    }
    if (encoding === 'gzip' || encoding === 'x-gzip') {
        return gunzipLimited(buffer, maxOutputLength)
    }
    if (encoding === 'deflate') {
        return inflateLimited(buffer, maxOutputLength)
    }
    if (encoding === 'br') {
        return brotliLimited(buffer, maxOutputLength)
    }
    return Promise.resolve(buffer)
}

function parseResponseData(
    buffer: Buffer,
    headers: IncomingHttpHeaders,
    responseType: OutboundResponseType,
): unknown {
    if (responseType === 'buffer') {
        return buffer
    }
    const text = buffer.toString('utf8')
    if (responseType === 'text') {
        return text
    }
    if (responseType === 'json') {
        if (!text) {
            return null
        }
        try {
            return JSON.parse(text) as unknown
        } catch {
            throw new OutboundRequestError('响应内容不是有效的 JSON')
        }
    }
    // auto：按 Content-Type 判断是否 JSON
    const contentType = String(headers['content-type'] ?? '').toLowerCase()
    if (contentType.includes('json') && text) {
        try {
            return JSON.parse(text) as unknown
        } catch {
            return text
        }
    }
    return text
}

async function sendRequestOnce(params: RequestOnceParams): Promise<{ raw: RawResponse, data?: unknown }> {
    const { responseType, maxResponseBytes, timeoutMs } = params
    const raw = await requestOnce(params)
    if (raw.isRedirect) {
        return { raw }
    }
    if (responseType === 'stream') {
        return { raw, data: raw.data }
    }
    const buffer = raw.data as Buffer
    const decoded = await withTimeout(decodeBuffer(buffer, raw.headers, maxResponseBytes), timeoutMs)
    if (maxResponseBytes !== undefined && decoded.length > maxResponseBytes) {
        throw new OutboundRequestError('响应内容超过大小限制')
    }
    const parsed = parseResponseData(decoded, raw.headers, responseType)
    return { raw, data: parsed }
}

/**
 * 发起出站 HTTP 请求（手动跟随重定向，逐跳校验目标与代理）
 */
export async function outboundRequest<T = unknown>(options: OutboundRequestOptions): Promise<OutboundResponse<T>> {
    const {
        url,
        method: rawMethod = 'GET',
        headers,
        query,
        data,
        timeoutMs = DEFAULT_TIMEOUT_MS,
        proxyUrl,
        maxResponseBytes,
        maxRedirects = DEFAULT_MAX_REDIRECTS,
        throwOnHttpError = true,
        responseType = 'auto',
        signal: externalSignal,
        ...ssrfOptions
    } = options
    if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
        throw new OutboundRequestError('请求超时时间无效')
    }
    if (!Number.isInteger(maxRedirects) || maxRedirects < 0) {
        throw new OutboundRequestError('重定向次数上限无效')
    }
    if (maxResponseBytes !== undefined && (!Number.isFinite(maxResponseBytes) || maxResponseBytes <= 0)) {
        throw new OutboundRequestError('响应大小上限无效')
    }
    if (externalSignal?.aborted) {
        throw timeoutError()
    }

    const guardOptions: SsrfGuardOptions = {
        guardEnabled: ssrfOptions.guardEnabled,
        allowPrivateNetwork: ssrfOptions.allowPrivateNetwork,
        allowedCidrs: ssrfOptions.allowedCidrs,
        blockedCidrs: ssrfOptions.blockedCidrs,
    }
    const initialUrl = mergeUrlQuery(url, query)
    const deadline = Date.now() + timeoutMs
    const baseHeaders = normalizeHeaders(headers)
    const proxy = proxyUrl
        ? await withTimeout(resolveOutboundProxyTarget(proxyUrl, guardOptions), remainingTime(deadline))
        : null
    const effectiveMaxBytes = responseType === 'stream'
        ? maxResponseBytes
        : (maxResponseBytes ?? DEFAULT_MAX_RESPONSE_BYTES)

    let currentUrl = initialUrl
    let currentMethod = rawMethod.toUpperCase()
    let currentData = data
    let currentHeaders = baseHeaders
    let redirects = 0

    for (;;) {
        const remaining = remainingTime(deadline)
        const target = await withTimeout(resolveOutboundTarget(currentUrl, guardOptions), remaining)
        const socket = await prepareSocket(target, proxy, remainingTime(deadline))
        let result: { raw: RawResponse, data?: unknown }
        let keepSocket = false
        try {
            result = await sendRequestOnce({
                target,
                socket,
                method: currentMethod,
                headers: currentHeaders,
                data: currentData,
                timeoutMs: remainingTime(deadline),
                maxResponseBytes: effectiveMaxBytes,
                responseType,
                externalSignal,
            })
            if (responseType === 'stream' && !result.raw.isRedirect && result.data instanceof Transform) {
                keepSocket = true
                result.data.once('close', () => socket?.destroy())
            }
        } finally {
            if (!keepSocket) {
                socket?.destroy()
            }
        }
        const { raw } = result
        if (raw.isRedirect && raw.location) {
            if (redirects >= maxRedirects) {
                throw new OutboundRequestError(`重定向次数超过上限（${maxRedirects}）`, 'ERR_TOO_MANY_REDIRECTS')
            }
            const nextUrl = new URL(raw.location, currentUrl).toString()
            const redirect = buildRedirectRequest({
                currentUrl,
                nextUrl,
                method: currentMethod,
                data: currentData,
                headers: currentHeaders,
            }, raw.status)
            currentUrl = nextUrl
            currentMethod = redirect.method
            currentData = redirect.data
            currentHeaders = redirect.headers
            redirects++
            continue
        }
        const response: OutboundResponse<T> = {
            status: raw.status,
            statusText: raw.statusText,
            headers: raw.headers,
            data: result.data as T,
            url: currentUrl,
        }
        if (throwOnHttpError && (response.status < 200 || response.status >= 300)) {
            throw new OutboundHttpError({
                status: response.status,
                statusText: response.statusText,
                headers: response.headers,
                data: response.data,
            })
        }
        return response
    }
}

/** 判断错误（含 cause 链）是否为 SSRF 拒绝 */
export function isSsrfBlockedError(error: unknown): boolean {
    let current: unknown = error
    for (let depth = 0; depth < 3 && current; depth++) {
        if (current instanceof SsrfBlockedError) {
            return true
        }
        if (current instanceof Error) {
            if (current.name === 'SsrfBlockedError') {
                return true
            }
            current = (current as Error & { cause?: unknown }).cause
        } else {
            break
        }
    }
    return false
}
