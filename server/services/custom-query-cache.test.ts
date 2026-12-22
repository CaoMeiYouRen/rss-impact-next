import { describe, expect, it } from 'vitest'
import { CustomQueryCache, resolveCacheTtlMs } from './custom-query-cache'

describe('CustomQueryCache', () => {
    it('TTL 配置解析', () => {
        expect(resolveCacheTtlMs({})).toBe(300000)
        expect(resolveCacheTtlMs({ CACHE_EXPIRE: '10' })).toBe(10000)
        expect(resolveCacheTtlMs({ CACHE_EXPIRE: '0' })).toBe(300000)
        expect(resolveCacheTtlMs({ CACHE_EXPIRE: 'bad' })).toBe(300000)
    })

    it('命中/过期/淘汰/前缀失效', () => {
        let now = 1000
        const cache = new CustomQueryCache({ maxEntries: 2, ttlMs: 1000, now: () => now })
        const value = { headers: { 'Content-Type': 'application/json' }, body: '{}' }

        cache.set('a:1', value)
        expect(cache.get('a:1')).toBe(value)
        now = 2001
        expect(cache.get('a:1')).toBeNull()
        expect(cache.size).toBe(0)

        now = 3000
        cache.set('a:1', value)
        cache.set('a:2', { ...value, body: '2' })
        cache.set('b:1', { ...value, body: 'b' })
        expect(cache.size).toBe(2)
        expect(cache.get('a:1')).toBeNull() // 最旧 a:1 被淘汰
        expect(cache.get('a:2')).not.toBeNull()
        expect(cache.get('b:1')).not.toBeNull()

        expect(cache.deleteByPrefix('b:')).toBe(1)
        expect(cache.delete('not-exist')).toBe(false)
        cache.clear()
        expect(cache.size).toBe(0)
    })
})
