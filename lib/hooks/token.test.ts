import { describe, expect, it } from 'vitest'
import { estimateTokens, limitToken, splitStringByToken } from './token'

describe('token 估算与切分', () => {
    it('ASCII 与中文采用保守估算', () => {
        expect(estimateTokens('')).toBe(0)
        expect(estimateTokens('abcd')).toBe(1)
        expect(estimateTokens('中文')).toBe(2)
        expect(estimateTokens('ab中文')).toBe(3)
    })

    it('limitToken 不超过上限', () => {
        expect(limitToken('abcdefgh', 1)).toBe('abcd')
        expect(limitToken('中文测试', 2)).toBe('中文')
        expect(limitToken('abc', 0)).toBe('')
    })

    it('splitStringByToken 保留全部内容并满足上限', () => {
        const text = 'abcdefghijklmnopqrstuvwxyz中文测试内容'
        const chunks = splitStringByToken(text, 2)
        expect(chunks.length).toBeGreaterThan(1)
        expect(chunks.join('')).toBe(text)
        for (const chunk of chunks) {
            expect(estimateTokens(chunk)).toBeLessThanOrEqual(2)
        }
        expect(splitStringByToken('', 2)).toEqual([])
        expect(splitStringByToken('abc', 0)).toEqual([])
        expect(splitStringByToken('abc', 10)).toEqual(['abc'])
    })
})
