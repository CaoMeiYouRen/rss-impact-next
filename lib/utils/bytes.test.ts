import { describe, it, expect } from 'vitest'
import { formatDataSize, isValidDataSize, parseDataSize } from './bytes'

describe('数据体积解析与格式化', () => {
    it('解析数字与新旧 better-bytes 常用单位', () => {
        expect(parseDataSize(0)).toBe(0)
        expect(parseDataSize(2048)).toBe(2048)
        expect(parseDataSize('+2048')).toBe(2048)
        expect(parseDataSize('10 B')).toBe(10)
        expect(parseDataSize('+1 GiB')).toBe(1073741824)
        expect(parseDataSize('1.5 KiB')).toBe(1536)
        expect(parseDataSize('1.5 B')).toBe(1)
        expect(parseDataSize('1.5')).toBe(1)
        expect(parseDataSize('2 MB')).toBe(2_000_000)
        expect(parseDataSize('1MB')).toBe(1_000_000)
        expect(parseDataSize('1 EB')).toBe(1e18)
        expect(parseDataSize('1 EiB')).toBe(1024 ** 6)
    })

    it('非法输入返回 NaN 且校验失败', () => {
        for (const value of ['', 'abc', '-1 GiB', '1 XB', '1K', '1M']) {
            expect(Number.isNaN(parseDataSize(value))).toBe(true)
            expect(isValidDataSize(value)).toBe(false)
        }
        expect(isValidDataSize(0)).toBe(true)
        expect(isValidDataSize('1 GiB')).toBe(true)
    })

    it('格式化为二进制单位并拒绝非法数值', () => {
        expect(formatDataSize(0)).toBe('0 B')
        expect(formatDataSize(1)).toBe('1 B')
        expect(formatDataSize(1024)).toBe('1.00 KiB')
        expect(formatDataSize(1536)).toBe('1.50 KiB')
        expect(formatDataSize(114514)).toBe('111.83 KiB')
        expect(formatDataSize(1073741824)).toBe('1.00 GiB')
        expect(() => formatDataSize(-1)).toThrow()
        expect(() => formatDataSize(1.5)).toThrow()
        expect(() => formatDataSize(Number.POSITIVE_INFINITY)).toThrow()
    })
})
