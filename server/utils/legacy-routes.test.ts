import { describe, expect, it } from 'vitest'
import { resolveLegacyRedirect } from './legacy-routes'

describe('旧版 UI 路由重定向', () => {
    it('映射旧路由并保留查询串', () => {
        expect(resolveLegacyRedirect('/feed')).toBe('/feeds')
        expect(resolveLegacyRedirect('/feed?foo=1&bar=2')).toBe('/feeds?foo=1&bar=2')
        expect(resolveLegacyRedirect('/category/')).toBe('/categories')
        expect(resolveLegacyRedirect('/article')).toBe('/articles')
        expect(resolveLegacyRedirect('/hook')).toBe('/hooks')
        expect(resolveLegacyRedirect('/webhook-log')).toBe('/hook-logs')
        expect(resolveLegacyRedirect('/custom-query')).toBe('/custom-queries')
        expect(resolveLegacyRedirect('/proxy-config')).toBe('/proxy-configs')
        expect(resolveLegacyRedirect('/resource')).toBe('/resources')
        expect(resolveLegacyRedirect('/admin/user')).toBe('/admin/users')
    })

    it('保留 locale 前缀', () => {
        expect(resolveLegacyRedirect('/en-US/feed')).toBe('/en-US/feeds')
        expect(resolveLegacyRedirect('/en-US/webhook-log?page=2')).toBe('/en-US/hook-logs?page=2')
        expect(resolveLegacyRedirect('/en-US/admin/user')).toBe('/en-US/admin/users')
    })

    it('新路由、未知路径与 API 不重定向', () => {
        expect(resolveLegacyRedirect('/feeds')).toBeNull()
        expect(resolveLegacyRedirect('/admin/users')).toBeNull()
        expect(resolveLegacyRedirect('/unknown')).toBeNull()
        expect(resolveLegacyRedirect('/api/feeds')).toBeNull()
        expect(resolveLegacyRedirect('/feed/extra')).toBeNull()
    })
})
