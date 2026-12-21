import { describe, expect, it } from 'vitest'
import { resolveSafeRedirect } from '@/utils/shared/redirect'

describe('resolveSafeRedirect', () => {
    it('接受站内路径并保留 query/hash', () => {
        expect(resolveSafeRedirect('/feeds')).toBe('/feeds')
        expect(resolveSafeRedirect('/en-US/feeds?page=2#top')).toBe('/en-US/feeds?page=2#top')
        expect(resolveSafeRedirect('  /about  ')).toBe('/about')
    })

    it('拒绝跨站、反斜杠与控制字符并回退 fallback', () => {
        expect(resolveSafeRedirect('//evil.example.com', '/fallback')).toBe('/fallback')
        expect(resolveSafeRedirect('/\\evil.com', '/fallback')).toBe('/fallback')
        expect(resolveSafeRedirect('/%5Cevil.com', '/fallback')).toBe('/fallback')
        expect(resolveSafeRedirect('/%5cevil.com', '/fallback')).toBe('/fallback')
        expect(resolveSafeRedirect('/foo\nbar', '/fallback')).toBe('/fallback')
        expect(resolveSafeRedirect('https://evil.example.com', '/fallback')).toBe('/fallback')
        expect(resolveSafeRedirect('javascript:alert(1)', '/fallback')).toBe('/fallback')
        expect(resolveSafeRedirect(undefined, '/fallback')).toBe('/fallback')
        expect(resolveSafeRedirect(123, '/fallback')).toBe('/fallback')
        expect(resolveSafeRedirect('', '/fallback')).toBe('/fallback')
    })
})
