import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { connect as netConnect, createServer as createNetServer, type Socket } from 'node:net'
import type { Readable } from 'node:stream'
import { gzipSync } from 'node:zlib'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
    outboundRequest,
    OutboundHttpError,
    OutboundRequestError,
    OutboundTimeoutError,
    isSsrfBlockedError,
    mergeUrlQuery,
} from './request'
import { SsrfBlockedError } from './url-guard'

let server: Server
let proxyServer: Server
let socksServer: ReturnType<typeof createNetServer>
let baseUrl: string
let proxyUrl: string
let socksUrl: string

function readBody(req: IncomingMessage): Promise<string> {
    return new Promise((resolve, reject) => {
        const chunks: Buffer[] = []
        req.on('data', (chunk: Buffer) => chunks.push(Buffer.from(chunk)))
        req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
        req.on('error', reject)
    })
}

async function startServer(): Promise<{ server: Server, baseUrl: string }> {
    const srv = createServer((req: IncomingMessage, res: ServerResponse) => {
        void (async () => {
            const parsed = new URL(req.url ?? '/', 'http://127.0.0.1')
            if (parsed.pathname === '/echo') {
                const body = await readBody(req)
                res.writeHead(200, { 'content-type': 'application/json', 'x-echo': 'ok' })
                res.end(JSON.stringify({
                    method: req.method,
                    path: parsed.pathname,
                    query: Object.fromEntries(parsed.searchParams.entries()),
                    headers: req.headers,
                    body,
                }))
                return
            }
            if (parsed.pathname === '/redirect') {
                res.writeHead(302, { location: '/echo?from=redirect' })
                res.end()
                return
            }
            if (parsed.pathname === '/redirect-metadata') {
                res.writeHead(302, { location: 'http://169.254.169.254/latest/meta-data/' })
                res.end()
                return
            }
            if (parsed.pathname === '/redirect-subdomain') {
                res.writeHead(302, { location: `${baseUrl.replace('127.0.0.1', 'localhost')}/echo` })
                res.end()
                return
            }
            if (parsed.pathname === '/large') {
                res.writeHead(200, { 'content-type': 'text/plain' })
                res.end('x'.repeat(2048))
                return
            }
            if (parsed.pathname === '/slow') {
                return
            }
            if (parsed.pathname === '/gzip') {
                const payload = gzipSync(Buffer.from(JSON.stringify({ compressed: true })))
                res.writeHead(200, { 'content-type': 'application/json', 'content-encoding': 'gzip' })
                res.end(payload)
                return
            }
            if (parsed.pathname === '/bomb') {
                const payload = gzipSync(Buffer.alloc(2 * 1024 * 1024, 'a'))
                res.writeHead(200, { 'content-type': 'text/plain', 'content-encoding': 'gzip' })
                res.end(payload)
                return
            }
            if (parsed.pathname === '/stream') {
                res.writeHead(200, { 'content-type': 'text/plain' })
                res.write('hello ')
                res.write('world')
                res.end()
                return
            }
            if (parsed.pathname === '/status') {
                res.writeHead(418, { 'content-type': 'application/json' })
                res.end(JSON.stringify({ error: 'teapot' }))
                return
            }
            res.writeHead(404, { 'content-type': 'text/plain' })
            res.end('Not Found')
        })()
    })
    return new Promise((resolve) => {
        srv.listen(0, '127.0.0.1', () => {
            const address = srv.address()
            const port = typeof address === 'object' && address ? address.port : 0
            resolve({ server: srv, baseUrl: `http://127.0.0.1:${port}` })
        })
    })
}

function startHttpProxy(): Promise<{ server: Server, url: string }> {
    const srv = createServer((_req: IncomingMessage, res: ServerResponse) => {
        res.writeHead(405)
        res.end()
    })
    srv.on('connect', (req: IncomingMessage, clientSocket: Socket, head: Buffer) => {
        const [host, port] = (req.url ?? '').split(':')
        const targetSocket = netConnect(Number(port), host, () => {
            clientSocket.write('HTTP/1.1 200 Connection Established\r\n\r\n')
            if (head.length > 0) {
                targetSocket.write(head)
            }
            clientSocket.pipe(targetSocket)
            targetSocket.pipe(clientSocket)
        })
        targetSocket.on('error', () => clientSocket.destroy())
        clientSocket.on('error', () => targetSocket.destroy())
    })
    return new Promise((resolve) => {
        srv.listen(0, '127.0.0.1', () => {
            const address = srv.address()
            const port = typeof address === 'object' && address ? address.port : 0
            resolve({ server: srv, url: `http://127.0.0.1:${port}` })
        })
    })
}


function startSocks5(): Promise<{ server: ReturnType<typeof createNetServer>, url: string }> {
    const srv = createNetServer((socket: Socket) => {
        let buffer = Buffer.alloc(0)
        let stage: 'greeting' | 'connect' | 'relay' = 'greeting'
        let upstream: Socket | null = null
        socket.on('error', () => { /* 忽略单连接错误 */ })
        socket.on('close', () => upstream?.destroy())
        socket.on('data', (data) => {
            buffer = Buffer.concat([buffer, Buffer.isBuffer(data) ? data : Buffer.from(data)])
            if (stage === 'greeting') {
                if (buffer.length < 2) {
                    return
                }
                const methods = buffer[1]!
                if (buffer.length < 2 + methods) {
                    return
                }
                buffer = buffer.subarray(2 + methods)
                socket.write(Buffer.from([0x05, 0x00]))
                stage = 'connect'
                if (buffer.length === 0) {
                    return
                }
            }
            if (stage === 'connect') {
                if (buffer.length < 7) {
                    return
                }
                const atyp = buffer[3]!
                let host = ''
                let port = 0
                let headerLen = 0
                if (atyp === 0x01) {
                    if (buffer.length < 10) {
                        return
                    }
                    host = [...buffer.subarray(4, 8)].join('.')
                    port = buffer.readUInt16BE(8)
                    headerLen = 10
                } else if (atyp === 0x03) {
                    const len = buffer[4]!
                    if (buffer.length < 5 + len + 2) {
                        return
                    }
                    host = buffer.subarray(5, 5 + len).toString()
                    port = buffer.readUInt16BE(5 + len)
                    headerLen = 5 + len + 2
                } else {
                    socket.destroy()
                    return
                }
                upstream = netConnect({ port, host })
                upstream.on('error', () => socket.destroy())
                upstream.on('connect', () => {
                    socket.write(Buffer.from([0x05, 0x00, 0x00, 0x01, 0, 0, 0, 0, 0, 0]))
                    const remainder = buffer.subarray(headerLen)
                    if (remainder.length > 0) {
                        upstream!.write(remainder)
                    }
                    socket.pipe(upstream!)
                    upstream!.pipe(socket)
                    stage = 'relay'
                })
            }
        })
    })
    return new Promise((resolve) => {
        srv.listen(0, '127.0.0.1', () => {
            const address = srv.address()
            const port = typeof address === 'object' && address ? address.port : 0
            resolve({ server: srv, url: `socks5://127.0.0.1:${port}` })
        })
    })
}

beforeAll(async () => {
    const started = await startServer()
    server = started.server
    baseUrl = started.baseUrl
    const proxy = await startHttpProxy()
    proxyServer = proxy.server
    proxyUrl = proxy.url
    const socks = await startSocks5()
    socksServer = socks.server
    socksUrl = socks.url
})

afterAll(async () => {
    server.closeAllConnections?.()
    proxyServer.closeAllConnections?.()
    await Promise.all([
        new Promise((resolve) => server.close(() => resolve(undefined))),
        new Promise((resolve) => proxyServer.close(() => resolve(undefined))),
        new Promise((resolve) => socksServer.close(() => resolve(undefined))),
    ])
})

describe('mergeUrlQuery', () => {
    it('合并查询参数并替换同名参数，支持数组与对象值', () => {
        const result = mergeUrlQuery('https://example.com/hook?token=old', {
            token: 'new',
            tags: ['a', 'b'],
            nested: { x: 1 },
            skip: undefined,
            nil: null,
        })
        const url = new URL(result)
        expect(url.searchParams.get('token')).toBe('new')
        expect(url.searchParams.getAll('tags')).toEqual(['a', 'b'])
        expect(url.searchParams.get('nested')).toBe('{"x":1}')
        expect(url.searchParams.has('skip')).toBe(false)
        expect(url.searchParams.has('nil')).toBe(false)
    })
})

describe('outboundRequest', () => {
    it('默认拒绝私网目标（Hook SSRF 策略）', async () => {
        await expect(outboundRequest({ url: `${baseUrl}/echo` })).rejects.toBeInstanceOf(SsrfBlockedError)
    })

    it('支持查询参数、自定义头、JSON 请求体与响应解析', async () => {
        const response = await outboundRequest<Record<string, unknown>>({
            url: `${baseUrl}/echo`,
            method: 'POST',
            query: { q: 'rss', mode: '1' },
            headers: { 'x-custom': 'hello', Authorization: 'Bearer secret' },
            data: { event: 'new-articles', count: 2 },
            allowPrivateNetwork: true,
        })
        expect(response.status).toBe(200)
        expect(response.statusText).toBe('OK')
        expect(response.headers['x-echo']).toBe('ok')
        expect(response.url).toBe(`${baseUrl}/echo?q=rss&mode=1`)
        expect(response.data.method).toBe('POST')
        expect(response.data.query).toEqual({ q: 'rss', mode: '1' })
        expect(response.data.headers).toMatchObject({
            'x-custom': 'hello',
            authorization: 'Bearer secret',
            'content-type': 'application/json',
        })
        expect(JSON.parse(String(response.data.body))).toEqual({ event: 'new-articles', count: 2 })
    })

    it('支持 PATCH/PURGE 等出站方法', async () => {
        const patch = await outboundRequest<Record<string, unknown>>({
            url: `${baseUrl}/echo`,
            method: 'PATCH',
            data: { a: 1 },
            allowPrivateNetwork: true,
        })
        expect(patch.data.method).toBe('PATCH')
        const purge = await outboundRequest<Record<string, unknown>>({
            url: `${baseUrl}/echo`,
            method: 'PURGE',
            allowPrivateNetwork: true,
        })
        expect(purge.data.method).toBe('PURGE')
    })

    it('逐跳跟随重定向，并执行 302 POST→GET 方法转换', async () => {
        const response = await outboundRequest<Record<string, unknown>>({
            url: `${baseUrl}/redirect`,
            method: 'POST',
            data: { a: 1 },
            headers: { Authorization: 'Bearer keep-same-origin' },
            allowPrivateNetwork: true,
        })
        expect(response.status).toBe(200)
        expect(response.url).toContain('/echo?from=redirect')
        expect(response.data.method).toBe('GET')
        expect(response.data.body).toBe('')
        expect((response.data.headers as Record<string, string>).authorization).toBe('Bearer keep-same-origin')
    })

    it('跨子域重定向时剥离 Authorization/Cookie', async () => {
        const response = await outboundRequest<Record<string, unknown>>({
            url: `${baseUrl}/redirect-subdomain`,
            headers: { Authorization: 'Bearer should-strip', Cookie: 'sid=1' },
            allowPrivateNetwork: true,
        })
        const headers = response.data.headers as Record<string, string | undefined>
        expect(headers.authorization).toBeUndefined()
        expect(headers.cookie).toBeUndefined()
    })

    it('重定向到元数据地址时逐跳拒绝', async () => {
        let error: unknown
        try {
            await outboundRequest({
                url: `${baseUrl}/redirect-metadata`,
                allowPrivateNetwork: true,
            })
        } catch (caught) {
            error = caught
        }
        expect(error).toBeInstanceOf(SsrfBlockedError)
        expect(isSsrfBlockedError(error)).toBe(true)
    })

    it('响应体超过上限时中止', async () => {
        await expect(outboundRequest({
            url: `${baseUrl}/large`,
            maxResponseBytes: 100,
            allowPrivateNetwork: true,
        })).rejects.toThrow('响应内容超过大小限制')
    })

    it('总超时抛出 OutboundTimeoutError', async () => {
        await expect(outboundRequest({
            url: `${baseUrl}/slow`,
            timeoutMs: 200,
            allowPrivateNetwork: true,
        })).rejects.toBeInstanceOf(OutboundTimeoutError)
    })

    it('自动解压 gzip 响应，并限制解压输出大小防解压炸弹', async () => {
        const response = await outboundRequest<{ compressed: boolean }>({
            url: `${baseUrl}/gzip`,
            allowPrivateNetwork: true,
        })
        expect(response.data).toEqual({ compressed: true })

        await expect(outboundRequest({
            url: `${baseUrl}/bomb`,
            maxResponseBytes: 50 * 1024,
            allowPrivateNetwork: true,
        })).rejects.toThrow('响应内容超过大小限制')
    })

    it('非 2xx 默认抛出 OutboundHttpError，可关闭', async () => {
        let error: unknown
        try {
            await outboundRequest({ url: `${baseUrl}/status`, allowPrivateNetwork: true })
        } catch (caught) {
            error = caught
        }
        expect(error).toBeInstanceOf(OutboundHttpError)
        const httpError = error as OutboundHttpError
        expect(httpError.status).toBe(418)
        expect(httpError.data).toEqual({ error: 'teapot' })

        const response = await outboundRequest<{ error: string }>({
            url: `${baseUrl}/status`,
            allowPrivateNetwork: true,
            throwOnHttpError: false,
        })
        expect(response.status).toBe(418)
        expect(response.data).toEqual({ error: 'teapot' })
    })

    it('支持流式响应与流式大小上限', async () => {
        const response = await outboundRequest<Readable>({
            url: `${baseUrl}/stream`,
            responseType: 'stream',
            allowPrivateNetwork: true,
        })
        const chunks: Buffer[] = []
        for await (const chunk of response.data) {
            chunks.push(Buffer.from(chunk as Buffer))
        }
        expect(Buffer.concat(chunks).toString('utf8')).toBe('hello world')

        const limited = await outboundRequest<Readable>({
            url: `${baseUrl}/large`,
            responseType: 'stream',
            maxResponseBytes: 100,
            allowPrivateNetwork: true,
        })
        await expect((async () => {
            for await (const chunk of limited.data) {
                void chunk
            }
        })()).rejects.toBeInstanceOf(OutboundRequestError)
    })

    it('经 HTTP/SOCKS5 代理发起请求，并拒绝带凭据的代理', async () => {
        const response = await outboundRequest<Record<string, unknown>>({
            url: `${baseUrl}/echo?via=proxy`,
            proxyUrl,
            allowPrivateNetwork: true,
        })
        expect(response.status).toBe(200)
        expect(response.data.method).toBe('GET')

        const socksResponse = await outboundRequest<Record<string, unknown>>({
            url: `${baseUrl}/echo?via=socks`,
            proxyUrl: socksUrl,
            allowPrivateNetwork: true,
        })
        expect(socksResponse.status).toBe(200)
        expect(socksResponse.data.method).toBe('GET')

        await expect(outboundRequest({
            url: `${baseUrl}/echo`,
            proxyUrl: proxyUrl.replace('http://', `http://user:pass@`),
            allowPrivateNetwork: true,
        })).rejects.toBeInstanceOf(SsrfBlockedError)
    })

    it('无效超时/重定向上限/大小上限直接拒绝', async () => {
        await expect(outboundRequest({ url: `${baseUrl}/echo`, timeoutMs: 0 })).rejects.toThrow('请求超时时间无效')
        await expect(outboundRequest({ url: `${baseUrl}/echo`, maxRedirects: -1 })).rejects.toThrow('重定向次数上限无效')
        await expect(outboundRequest({ url: `${baseUrl}/echo`, maxResponseBytes: 0 })).rejects.toThrow('响应大小上限无效')
    })
})

