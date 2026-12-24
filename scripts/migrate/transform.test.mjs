import { describe, expect, it } from 'vitest'
import {
    mapLegacyArticle,
    mapLegacyCategory,
    mapLegacyCustomQuery,
    mapLegacyFeed,
    mapLegacyHook,
    mapLegacyHookLog,
    mapLegacyProxyConfig,
    mapLegacyUser,
    parseJsonArray,
    parseJsonObject,
    sanitizeLogValue,
} from './transform.mjs'

describe('旧库行转换', () => {
    it('用户：角色取最高权限、邮箱归一化、demo 用户跳过、auth0Id 生成 Account、旧密码不迁移', () => {
        const admin = mapLegacyUser({
            id: 1,
            username: 'admin',
            email: 'Admin@Example.com',
            roles: 'admin,user',
            emailVerified: 1,
            avatar: 'https://example.com/a.png',
            accessToken: 'legacy-token',
            auth0Id: 'auth0|admin',
        })
        expect(admin.user).toMatchObject({
            id: '1',
            email: 'admin@example.com',
            name: 'admin',
            role: 'admin',
            email_verified: true,
            image: 'https://example.com/a.png',
            password: null,
        })
        expect(admin.auth0Account).toMatchObject({
            account_id: 'auth0|admin',
            provider_id: 'auth0',
            user_id: '1',
            password: null,
        })
        expect(admin.warnings).toEqual(['legacy_password_hash_not_migrated', 'legacy_access_token_not_migrated'])
        expect(JSON.stringify(admin)).not.toContain('legacy-token')

        expect(mapLegacyUser({ id: 3, username: 'demo', email: 'demo@example.com', roles: 'user,demo' })).toEqual({ skip: 'demo_user_skipped' })
        expect(mapLegacyUser({ id: 5, username: 'x', email: 'x@example.com', roles: 'user' }, 'custom-idp').user.role).toBe('user')
        const custom = mapLegacyUser({ id: 6, username: 'y', email: 'y@example.com', roles: 'user', auth0Id: 'sub|y' }, 'custom-idp')
        expect(custom.auth0Account.provider_id).toBe('custom-idp')
    })

    it('代理：拒绝内嵌凭据/非法协议，合法 URL 保留', () => {
        expect(mapLegacyProxyConfig({ id: 1, userId: 1, name: 'p', url: 'http://127.0.0.1:7890' }).row.url).toBe('http://127.0.0.1:7890')
        expect(mapLegacyProxyConfig({ id: 2, userId: 1, name: 'p', url: 'http://user:pass@proxy.example.com:8080' })).toEqual({ skip: 'proxy_credentials_require_manual_setup' })
        expect(mapLegacyProxyConfig({ id: 3, userId: 1, name: 'p', url: 'ftp://proxy.example.com' })).toEqual({ skip: 'proxy_unsupported_protocol' })
        expect(mapLegacyProxyConfig({ id: 4, userId: 1, name: 'p', url: 'not-a-url' })).toEqual({ skip: 'proxy_invalid_url' })
    })

    it('订阅/文章：cron 默认回退、缺失关联置空、文章分类 JSON 容错', () => {
        const refs = { categories: new Set(['10']), proxyConfigs: new Set(), feeds: new Set(['30']) }
        const feed = mapLegacyFeed({
            id: 31,
            userId: 2,
            url: 'https://example.com/f.xml',
            title: 'F',
            cron: 'UNKNOWN',
            categoryId: 999,
            proxyConfigId: 20,
            isEnabled: 0,
            isFullText: 1,
        }, refs)
        expect(feed.row).toMatchObject({ cron: 'EVERY_10_MINUTES', category_id: null, proxy_config_id: null, is_enabled: false, is_full_text: true })
        expect(feed.warnings).toEqual(['feed_unknown_cron_defaulted', 'feed_missing_category_nulled', 'feed_missing_proxy_nulled'])

        const article = mapLegacyArticle({
            id: 41,
            userId: 2,
            guid: 'g',
            feedId: 999,
            categories: 'not-json',
            enclosureLength: 10,
        }, refs)
        expect(article.row).toMatchObject({ feed_id: null, categories: '[]', is_read: false, enclosure_length: 10 })
        expect(article.warnings).toContain('article_missing_feed_nulled')
        expect(article.warnings).toContain('article_categories_invalid_json')
    })

    it('Hook：未知类型跳过、非法 JSON 回退空对象、缺失代理置空', () => {
        const refs = { proxyConfigs: new Set(['20']) }
        expect(mapLegacyHook({ id: 1, userId: 1, name: 'h', type: 'bad', config: '{}' }, refs)).toEqual({ skip: 'hook_unknown_type' })
        const hook = mapLegacyHook({
            id: 2,
            userId: 1,
            name: 'h',
            type: 'notification',
            config: 'not-json',
            filter: 'not-json',
            filterout: '{"title":"x"}',
            isReversed: 1,
            proxyConfigId: 21,
        }, refs)
        expect(hook.row).toMatchObject({
            config: '{}',
            filter: '{}',
            filterout: '{"title":"x"}',
            is_reversed: true,
            proxy_config_id: null,
        })
        expect(hook.warnings).toEqual([
            'hook_config_invalid_json',
            'hook_filter_invalid_json',
            'hook_missing_proxy_nulled',
        ])
    })

    it('CustomQuery：范围/格式回退默认、key 保留或标记缺失', () => {
        const query = mapLegacyCustomQuery({
            id: 62,
            userId: 2,
            name: 'q',
            scope: 'weird',
            format: 'xml',
            key: null,
            filter: '{}',
            filterout: 'not-json',
        })
        expect(query.row).toMatchObject({ scope: 'all', format: 'rss2.0', key: null, use_ai_summary: false })
        expect(query.warnings).toEqual([
            'custom_query_unknown_scope_defaulted',
            'custom_query_unknown_format_defaulted',
            'custom_query_filterout_invalid_json',
        ])
        const preserved = mapLegacyCustomQuery({ id: 60, userId: 2, name: 'q', scope: 'feed', format: 'atom', key: 'custom-query-key:keep' })
        expect(preserved.row).toMatchObject({ scope: 'feed', format: 'atom', key: 'custom-query-key:keep' })
    })

    it('HookLog：脱敏 data/headers、非法 JSON 置空、缺失关联置空、未知状态回退 unknown', () => {
        const refs = { hooks: new Set(['50']), feeds: new Set(['30']) }
        const log = mapLegacyHookLog({
            id: 90,
            userId: 2,
            hookId: 50,
            feedId: 30,
            type: 'webhook',
            status: 'success',
            statusCode: 200,
            statusText: 'OK',
            data: '{"ok":true,"token":"secret-token"}',
            headers: '{"Authorization":"Bearer legacy-token","X-Keep":"yes"}',
        }, refs)
        const data = JSON.parse(log.row.data)
        const headers = JSON.parse(log.row.headers)
        expect(data).toEqual({ ok: true, token: '[REDACTED]' })
        expect(headers).toEqual({ Authorization: '[REDACTED]', 'X-Keep': 'yes' })
        expect(log.row).toMatchObject({ hook_id: '50', feed_id: '30', retry_count: 0, status: 'success' })

        const invalid = mapLegacyHookLog({
            id: 91,
            userId: 2,
            hookId: 999,
            feedId: 999,
            type: 'webhook',
            status: 'weird',
            statusCode: 500,
            data: 'bad-json',
            headers: null,
        }, refs)
        expect(invalid.row).toMatchObject({ hook_id: null, feed_id: null, status: 'unknown', data: null, headers: null })
        expect(invalid.warnings).toContain('hook_log_unknown_status_defaulted')
        expect(invalid.warnings).toContain('hook_log_missing_hook_nulled')
        expect(invalid.warnings).toContain('hook_log_missing_feed_nulled')
        expect(invalid.warnings).toContain('hook_log_data_invalid_json')

        expect(mapLegacyHookLog({ id: 93, userId: 2, type: 'unknown', status: 'success' }, refs)).toEqual({ skip: 'hook_log_unknown_type' })
    })

    it('时间统一为空格格式（UTC，跨引擎 DATETIME 兼容）', () => {
        const fromDate = mapLegacyCategory({ id: 1, userId: 1, name: 'c', createdAt: new Date('2024-08-01T08:00:00.000Z') })
        expect(fromDate.row.created_at).toBe('2024-08-01 08:00:00.000')
        const fromIso = mapLegacyCategory({ id: 2, userId: 1, name: 'c', createdAt: '2024-08-01T08:00:00.000Z' })
        expect(fromIso.row.created_at).toBe('2024-08-01 08:00:00.000')
        const fromLegacy = mapLegacyCategory({ id: 3, userId: 1, name: 'c', createdAt: '2024-08-01 08:00:00' })
        expect(fromLegacy.row.created_at).toBe('2024-08-01 08:00:00')
        const fallback = mapLegacyCategory({ id: 4, userId: 1, name: 'c' })
        expect(fallback.row.created_at).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\.\d{3}$/u)
    })

    it('JSON 解析与日志脱敏工具', () => {
        expect(parseJsonObject('{"a":1}')).toEqual({ value: { a: 1 }, ok: true })
        expect(parseJsonObject('[]')).toEqual({ value: {}, ok: false })
        expect(parseJsonArray('["a"]')).toEqual({ value: ['a'], ok: true })
        expect(sanitizeLogValue({ nested: { password: 'x', list: [{ apiKey: 'y', ok: 1 }] } })).toEqual({
            nested: { password: '[REDACTED]', list: [{ apiKey: '[REDACTED]', ok: 1 }] },
        })
        expect(sanitizeLogValue({ url: 'https://example.com/a?token=secret&x=1' })).toEqual({
            url: 'https://example.com/a?token=[REDACTED]&x=1',
        })
        const huge = sanitizeLogValue({ text: 'x'.repeat(9000) })
        expect(huge).toMatchObject({ truncated: true })
    })
})
