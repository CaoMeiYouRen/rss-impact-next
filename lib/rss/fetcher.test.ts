process.env.ALLOW_PRIVATE_FEED_URLS = 'true'
import { createServer, type Server, type IncomingMessage, type ServerResponse } from 'node:http'
import { connect as netConnect, createServer as createNetServer, type Socket } from 'node:net'
import { describe, it, expect, afterAll, beforeAll } from 'vitest'
import { FetchHttpError, fetchUrl, isHttpProxyUrl, isSocksProxyUrl, parseRetryAfterMs } from './fetcher'

let server: Server
let httpProxyServer: Server
let socks5Server: ReturnType<typeof createNetServer>
let baseUrl: string
let httpProxyPort: number
let socks5Port: number

function startServer(): Promise<{ server: Server, baseUrl: string }> {
    const srv = createServer((req: IncomingMessage, res: ServerResponse) => {
        const url = req.url ?? ''
        if (url === '/feed.xml') {
            res.writeHead(200, { 'content-type': 'application/rss+xml' })
            res.end('<rss version="2.0"><channel><title>测试</title></channel></rss>')
            return
        }
        if (url === '/empty') {
            res.writeHead(200, { 'content-type': 'text/plain' })
            res.end('')
            return
        }
        if (url === '/slow') {
            // 不响应，等待客户端超时
            return
        }
        if (url === '/redirect') {
            res.writeHead(302, { location: '/feed.xml' })
            res.end()
            return
        }
        if (url === '/large') {
            res.writeHead(200, { 'content-type': 'text/plain' })
            res.end('x'.repeat(2048))
            return
        }
        if (url === '/rate-limited') {
            res.writeHead(429, { 'content-type': 'text/plain', 'retry-after': '2' })
            res.end('Too Many Requests')
            return
        }
        res.writeHead(404, { 'content-type': 'text/plain' })
        res.end('Not Found')
    })
    return new Promise((resolve) => {
        srv.listen(0, '127.0.0.1', () => {
            const address = srv.address()
            const port = typeof address === 'object' && address ? address.port : 0
            resolve({ server: srv, baseUrl: `http://127.0.0.1:${port}` })
        })
    })
}

/** 简易 HTTP 代理：CONNECT 隧道转发（覆盖 http/https 目标） */
function startHttpProxy(): Promise<{ server: Server, port: number }> {
    const srv = createServer((req: IncomingMessage, res: ServerResponse) => {
        res.writeHead(405)
        res.end()
    })
    srv.on('connect', (req: IncomingMessage, clientSocket: Socket, head: Buffer) => {
        const [host, port] = (req.url ?? '').split(':')
        const targetSocket = netConnect(Number(port), host, () => {
            clientSocket.write('HTTP/1.1 200 Connection Established\r\n\r\n')
            if (head.length > 0) {
                targetSocket.write(Buffer.isBuffer(head) ? head : Buffer.from(head))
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
            resolve({ server: srv, port: typeof address === 'object' && address ? address.port : 0 })
        })
    })
}

/** 简易 SOCKS5 代理（RFC 1928：无认证 + CONNECT），用于验证 socks 拉取链路 */
function startSocks5(): Promise<{ server: ReturnType<typeof createNetServer>, port: number }> {
    const srv = createNetServer((socket: Socket) => {
        let buffer = Buffer.alloc(0)
        let stage: 'greeting' | 'connect' | 'relay' = 'greeting'
        let upstream: Socket | null = null

        socket.on('error', () => { /* 单连接错误忽略，避免进程崩溃 */ })
        socket.on('close', () => {
            upstream?.destroy()
        })
        socket.on('data', (data) => {
            buffer = Buffer.concat([buffer, Buffer.isBuffer(data) ? data : Buffer.from(data)])
            if (stage === 'greeting') {
                if (buffer.length < 2) {
                    return
                }
                const nmethods = buffer[1]!
                if (buffer.length < 2 + nmethods) {
                    return
                }
                buffer = buffer.subarray(2 + nmethods)
                socket.write(Buffer.from([0x05, 0x00])) // 无认证
                stage = 'connect'
                if (buffer.length === 0) {
                    return
                }
            }
            if (stage === 'connect') {
                if (buffer.length < 7) {
                    return
                }
                const cmd = buffer[1]!
                const atyp = buffer[3]!
                let host = ''
                let port = 0
                let headerLen = 0
                if (atyp === 0x01) { // IPv4
                    if (buffer.length < 10) {
                        return
                    }
                    host = [...buffer.subarray(4, 8)].join('.')
                    port = buffer.readUInt16BE(8)
                    headerLen = 10
                } else if (atyp === 0x03) { // 域名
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
                if (cmd !== 0x01) { // 仅支持 CONNECT
                    socket.write(Buffer.from([0x05, 0x07, 0x00, 0x01, 0, 0, 0, 0, 0, 0]))
                    socket.destroy()
                    return
                }
                upstream = netConnect({ port, host })
                upstream.on('error', () => socket.destroy())
                upstream.on('connect', () => {
                    socket.write(Buffer.from([0x05, 0x00, 0x00, 0x01, 0, 0, 0, 0, 0, 0])) // success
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
            resolve({ server: srv, port: typeof address === 'object' && address ? address.port : 0 })
        })
    })
}

beforeAll(async () => {
    const feed = await startServer()
    server = feed.server
    baseUrl = feed.baseUrl
    const httpProxy = await startHttpProxy()
    httpProxyServer = httpProxy.server
    httpProxyPort = httpProxy.port
    const socks5 = await startSocks5()
    socks5Server = socks5.server
    socks5Port = socks5.port
})

afterAll(async () => {
    await new Promise((resolve) => {
        socks5Server.close(() => resolve(undefined))
        httpProxyServer.close(() => resolve(undefined))
        server.close(() => resolve(undefined))
    })
})

describe('isHttpProxyUrl / isSocksProxyUrl', () => {
    it('识别 http/https/socks 代理协议', () => {
        expect(isHttpProxyUrl('http://127.0.0.1:7890')).toBe(true)
        expect(isHttpProxyUrl('https://proxy.example.com:443')).toBe(true)
        expect(isSocksProxyUrl('socks://127.0.0.1:1080')).toBe(true)
        expect(isSocksProxyUrl('socks5://127.0.0.1:1080')).toBe(true)
        expect(isHttpProxyUrl('socks5://127.0.0.1:1080')).toBe(false)
    })
})

describe('fetchUrl', () => {
    it('成功拉取文本内容（直连）', async () => {
        const text = await fetchUrl(`${baseUrl}/feed.xml`)
        expect(text).toContain('<channel><title>测试</title></channel>')
    })

    it('非 2xx 状态码抛出错误（含状态码信息）', async () => {
        await expect(fetchUrl(`${baseUrl}/missing`)).rejects.toThrow('HTTP 404')
    })

    it('空响应抛出错误', async () => {
        await expect(fetchUrl(`${baseUrl}/empty`)).rejects.toThrow('响应内容为空')
    })

    it('超时抛出错误', async () => {
        await expect(fetchUrl(`${baseUrl}/slow`, { timeoutMs: 500 })).rejects.toThrow(/超时|timeout/i)
    })

    it('响应超过 maxBytes 上限时中止', async () => {
        await expect(fetchUrl(`${baseUrl}/large`, { maxBytes: 100 })).rejects.toThrow('响应内容超过大小限制')
    })

    it('跟随重定向（302 → 200）', async () => {
        const text = await fetchUrl(`${baseUrl}/redirect`)
        expect(text).toContain('<channel><title>测试</title></channel>')
    })

    it('经 http 代理成功拉取（CONNECT 隧道真实链路）', async () => {
        const text = await fetchUrl(`${baseUrl}/feed.xml`, { proxyUrl: `http://127.0.0.1:${httpProxyPort}` })
        expect(text).toContain('<channel><title>测试</title></channel>')
    })

    it('非 2xx 抛出 FetchHttpError 并携带状态码与 Retry-After', async () => {
        let caught: unknown
        try {
            await fetchUrl(`${baseUrl}/rate-limited`)
        } catch (error) {
            caught = error
        }
        expect(caught).toBeInstanceOf(FetchHttpError)
        expect((caught as FetchHttpError).status).toBe(429)
        expect((caught as FetchHttpError).retryAfterMs).toBe(2000)
        expect((caught as FetchHttpError).message).toContain('HTTP 429')
    })

    it('parseRetryAfterMs 支持秒数与 HTTP 日期', () => {
        const now = Date.parse('2026-12-30T00:00:00Z')
        expect(parseRetryAfterMs('2', now)).toBe(2000)
        expect(parseRetryAfterMs('Wed, 30 Dec 2026 00:00:10 GMT', now)).toBe(10_000)
        expect(parseRetryAfterMs('invalid', now)).toBeUndefined()
        expect(parseRetryAfterMs('', now)).toBeUndefined()
        expect(parseRetryAfterMs('-1', now)).toBeUndefined()
    })

    it('http 代理下目标 404 抛出错误', async () => {
        await expect(fetchUrl(`${baseUrl}/missing`, { proxyUrl: `http://127.0.0.1:${httpProxyPort}` }))
            .rejects.toThrow('HTTP 404')
    })

    it('经 socks5 代理成功拉取（真实代理链路）', async () => {
        const text = await fetchUrl(`${baseUrl}/feed.xml`, { proxyUrl: `socks5://127.0.0.1:${socks5Port}` })
        expect(text).toContain('<channel><title>测试</title></channel>')
    })

    it('socks 代理下跟随重定向（302 → 200）', async () => {
        const text = await fetchUrl(`${baseUrl}/redirect`, { proxyUrl: `socks5://127.0.0.1:${socks5Port}` })
        expect(text).toContain('<channel><title>测试</title></channel>')
    })

    it('socks 代理下目标 404 抛出错误', async () => {
        await expect(fetchUrl(`${baseUrl}/missing`, { proxyUrl: `socks5://127.0.0.1:${socks5Port}` }))
            .rejects.toThrow('HTTP 404')
    })

    it('无效代理协议与代理凭据直接拒绝', async () => {
        await expect(fetchUrl(`${baseUrl}/feed.xml`, { proxyUrl: 'ftp://127.0.0.1:21' }))
            .rejects.toThrow('仅支持 http/https/socks/socks5 代理协议')
        await expect(fetchUrl(`${baseUrl}/feed.xml`, { proxyUrl: `http://user:pass@127.0.0.1:${httpProxyPort}` }))
            .rejects.toThrow('代理 URL 不能包含凭据')
    })

    it('代理接受连接但不应答 CONNECT 时超时并关闭 socket', async () => {
        let acceptedSocket: Socket | null = null
        let closed = false
        const hangingProxy = createNetServer((socket) => {
            acceptedSocket = socket
            socket.resume()
            socket.on('close', () => {
                closed = true
            })
        })
        await new Promise<void>((resolve) => {
            hangingProxy.listen(0, '127.0.0.1', () => resolve())
        })
        const address = hangingProxy.address()
        const port = typeof address === 'object' && address ? address.port : 0
        try {
            await expect(fetchUrl(`${baseUrl}/feed.xml`, {
                proxyUrl: `http://127.0.0.1:${port}`,
                timeoutMs: 300,
            })).rejects.toThrow(/超时|timeout/i)
            await new Promise((resolve) => setTimeout(resolve, 100))
            expect(acceptedSocket).not.toBeNull()
            expect(closed).toBe(true)
        } finally {
            if (acceptedSocket && !closed) {
                (acceptedSocket as Socket).destroy()
            }
            await new Promise<void>((resolve) => {
                hangingProxy.close(() => resolve())
                setTimeout(() => resolve(), 500)
            })
        }
    })

    it('默认拒绝连接私网代理（环境开关关闭时）', async () => {
        const previous = process.env.ALLOW_PRIVATE_FEED_URLS
        delete process.env.ALLOW_PRIVATE_FEED_URLS
        try {
            await expect(fetchUrl('https://example.com/feed.xml', {
                proxyUrl: `http://127.0.0.1:${httpProxyPort}`,
            })).rejects.toThrow('禁止访问本地或内网地址')
        } finally {
            if (previous === undefined) {
                delete process.env.ALLOW_PRIVATE_FEED_URLS
            } else {
                process.env.ALLOW_PRIVATE_FEED_URLS = previous
            }
        }
    })
})
