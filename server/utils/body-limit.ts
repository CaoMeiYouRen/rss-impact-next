import type { IncomingMessage } from 'node:http'
import type { H3Event } from 'h3'
import { getNormalizedPathname } from './request-path'

/** 通用 API JSON 请求体上限（256 KiB） */
export const DEFAULT_BODY_LIMIT = 256 * 1024
/** 认证接口请求体上限（128 KiB） */
export const AUTH_BODY_LIMIT = 128 * 1024
/** OPML 导入请求体上限（16 MiB，容纳 10MB XML + JSON 转义开销） */
export const IMPORT_BODY_LIMIT = 16 * 1024 * 1024

const PAYLOAD_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

export function getBodyLimitForPath(path: string): number | null {
    const pathname = getNormalizedPathname(path)
    if (!pathname.startsWith('/api/')) {
        return null
    }
    if (pathname === '/api/feeds/import') {
        return IMPORT_BODY_LIMIT
    }
    if (pathname.startsWith('/api/auth/')) {
        return AUTH_BODY_LIMIT
    }
    return DEFAULT_BODY_LIMIT
}

export function payloadTooLargeError(): Error {
    const error = new Error('请求体过大') as Error & { statusCode: number, statusMessage: string }
    error.statusCode = 413
    error.statusMessage = 'Payload Too Large'
    return error
}

export function readStreamWithLimit(stream: IncomingMessage, limit: number): Promise<Buffer> {
    return new Promise((resolve, reject) => {
        const chunks: Buffer[] = []
        let total = 0
        let settled = false

        const cleanup = () => {
            stream.removeListener('data', onData)
            stream.removeListener('end', onEnd)
            stream.removeListener('error', onError)
            stream.removeListener('aborted', onAborted)
            stream.removeListener('close', onClose)
        }
        const onData = (chunk: Buffer | string) => {
            if (settled) {
                return
            }
            const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
            total += buffer.length
            if (total > limit) {
                settled = true
                cleanup()
                stream.resume()
                reject(payloadTooLargeError())
                return
            }
            chunks.push(buffer)
        }
        const onEnd = () => {
            if (settled) {
                return
            }
            settled = true
            cleanup()
            resolve(Buffer.concat(chunks))
        }
        const onError = (error: Error) => {
            if (settled) {
                return
            }
            settled = true
            cleanup()
            reject(error)
        }

        const onAborted = () => {
            if (settled) {
                return
            }
            settled = true
            cleanup()
            reject(new Error('请求体读取中断'))
        }
        const onClose = () => {
            if (settled) {
                return
            }
            settled = true
            cleanup()
            reject(new Error('请求体连接已关闭'))
        }
        stream.on('data', onData)
        stream.on('end', onEnd)
        stream.on('error', onError)
        stream.on('aborted', onAborted)
        stream.on('close', onClose)
    })
}

export async function enforceBodyLimit(event: H3Event, limit: number): Promise<void> {
    if (!PAYLOAD_METHODS.has(event.method.toUpperCase())) {
        return
    }
    const req = event.node.req
    const contentLengthHeader = req.headers['content-length']
    if (contentLengthHeader !== undefined) {
        const contentLength = Number(contentLengthHeader)
        if (Number.isFinite(contentLength) && contentLength > limit) {
            throw payloadTooLargeError()
        }
    }
    const hasChunked = /\bchunked\b/i.test(String(req.headers['transfer-encoding'] ?? ''))
    const hasBody = (contentLengthHeader !== undefined && Number(contentLengthHeader) > 0) || hasChunked
    if (!hasBody) {
        return
    }
    const body = await readStreamWithLimit(req, limit)
    ;(event as unknown as { _requestBody?: Buffer })._requestBody = body
}
