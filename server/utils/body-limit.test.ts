import { Readable } from 'node:stream'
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

    it('读取未超限内容', async () => {
        const body = await readStreamWithLimit(createStream(['abc', 'def']), 10)
        expect(body.toString()).toBe('abcdef')
    })

    it('超过上限时返回 413 错误', async () => {
        await expect(readStreamWithLimit(createStream(['1234', '5678']), 6))
            .rejects.toMatchObject({ statusCode: 413 })
    })
})
