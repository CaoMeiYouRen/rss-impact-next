import { PassThrough, Readable } from 'node:stream'
import type { IncomingMessage } from 'node:http'
import { describe, expect, it } from 'vitest'
import { AUTH_BODY_LIMIT, DEFAULT_BODY_LIMIT, IMPORT_BODY_LIMIT, getBodyLimitForPath, readStreamWithLimit } from './body-limit'

function createStream(chunks: string[]): IncomingMessage {
    return Readable.from(chunks.map((chunk) => Buffer.from(chunk))) as unknown as IncomingMessage
}

describe('请求体大小限制', () => {
    it('按路径返回不同上限', () => {
        expect(getBodyLimitForPath('/api/feeds')).toBe(DEFAULT_BODY_LIMIT)
        expect(getBodyLimitForPath('/api/auth/sign-up/email')).toBe(AUTH_BODY_LIMIT)
        expect(getBodyLimitForPath('/api/feeds/import')).toBe(IMPORT_BODY_LIMIT)
        expect(getBodyLimitForPath('/api/feeds/%69mport?x=1')).toBe(IMPORT_BODY_LIMIT)
        expect(getBodyLimitForPath('/feeds')).toBeNull()
    })

    it('读取未超限内容并清理监听器', async () => {
        const stream = createStream(['abc', 'def'])
        const body = await readStreamWithLimit(stream, 10)
        expect(body.toString()).toBe('abcdef')
        expect(stream.listenerCount('data')).toBe(0)
        expect(stream.listenerCount('end')).toBe(0)
        expect(stream.listenerCount('error')).toBe(0)
    })

    it('超过上限时返回 413 错误', async () => {
        await expect(readStreamWithLimit(createStream(['1234', '5678']), 6))
            .rejects.toMatchObject({ statusCode: 413 })
    })

    it('流中断或连接关闭时拒绝并清理', async () => {
        const aborted = new PassThrough()
        const abortPromise = readStreamWithLimit(aborted as unknown as IncomingMessage, 1024)
        aborted.emit('aborted')
        await expect(abortPromise).rejects.toThrow('请求体读取中断')

        const closed = new PassThrough()
        const closePromise = readStreamWithLimit(closed as unknown as IncomingMessage, 1024)
        closed.emit('close')
        await expect(closePromise).rejects.toThrow('请求体连接已关闭')
    })
})
