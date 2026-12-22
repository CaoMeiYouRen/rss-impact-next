import { describe, expect, it } from 'vitest'
import { HOOK_SECRET_MASK, maskHookSecrets, mergeHookSecrets, restoreHookSecrets } from './hook-secret'

describe('maskHookSecrets', () => {
    it('notification 配置掩码 token/password/remoteForwardKey，保留非敏感字段', () => {
        const config = {
            type: 'WPush',
            config: {
                WPUSH_TOKEN: 'wpush-token',
                DISCORD_WEBHOOK: 'https://discord.com/api/webhooks/1/token',
                NTFY_AUTH: 'Basic abc',
                EMAIL_HOST: 'smtp.example.com',
                EMAIL_PASS: 'email-pass',
                EMAIL_PORT: 465,
            },
            option: { accessToken: 'option-token', msgtype: 'markdown' },
            isMarkdown: true,
            remotePushUrl: 'https://push.example.com',
            remoteForwardKey: 'forward-key',
        }
        const masked = maskHookSecrets('notification', config) as typeof config
        expect(masked.config.WPUSH_TOKEN).toBe(HOOK_SECRET_MASK)
        expect(masked.config.EMAIL_PASS).toBe(HOOK_SECRET_MASK)
        expect(masked.config.DISCORD_WEBHOOK).toBe(HOOK_SECRET_MASK)
        expect(masked.config.NTFY_AUTH).toBe(HOOK_SECRET_MASK)
        expect(masked.config.EMAIL_HOST).toBe('smtp.example.com')
        expect(masked.config.EMAIL_PORT).toBe(465)
        expect(masked.option.accessToken).toBe(HOOK_SECRET_MASK)
        expect(masked.option.msgtype).toBe('markdown')
        expect(masked.remoteForwardKey).toBe(HOOK_SECRET_MASK)
        expect(masked.remotePushUrl).toBe('https://push.example.com')
        expect(masked.isMarkdown).toBe(true)
        // 不修改入参
        expect(config.config.WPUSH_TOKEN).toBe('wpush-token')
        expect(config.remoteForwardKey).toBe('forward-key')
    })

    it('webhook header 按敏感 key 掩码', () => {
        const config = {
            url: 'https://example.com/hook',
            headers: {
                Authorization: 'Bearer x',
                Cookie: 'sid=1',
                'x-api-key': 'k',
                'X-Custom': 'keep',
            },
        }
        const masked = maskHookSecrets('webhook', config) as typeof config
        expect(masked.headers.Authorization).toBe(HOOK_SECRET_MASK)
        expect(masked.headers.Cookie).toBe(HOOK_SECRET_MASK)
        expect(masked.headers['x-api-key']).toBe(HOOK_SECRET_MASK)
        expect(masked.headers['X-Custom']).toBe('keep')
    })

    it('qBittorrent password / AI apiKey 掩码，非敏感字段与 maxTokens 保留', () => {
        const qbit = maskHookSecrets('bitTorrent', {
            username: 'admin',
            password: 'secret',
            baseUrl: 'http://localhost:8080/',
        }) as Record<string, unknown>
        expect(qbit.password).toBe(HOOK_SECRET_MASK)
        expect(qbit.username).toBe('admin')

        const ai = maskHookSecrets('aiSummary', {
            apiKey: 'sk-123',
            maxTokens: 2048,
            maxContextLength: 4096,
            endpoint: 'https://api.openai.com/v1',
        }) as Record<string, unknown>
        expect(ai.apiKey).toBe(HOOK_SECRET_MASK)
        expect(ai.maxTokens).toBe(2048)
        expect(ai.maxContextLength).toBe(4096)
        expect(ai.endpoint).toBe('https://api.openai.com/v1')
    })

    it('嵌套对象/数组路径同样掩码', () => {
        const config = {
            items: [
                { name: 'a', token: 't1' },
                { name: 'b', nested: { password: 'p2' } },
            ],
        }
        const masked = maskHookSecrets('notification', config) as typeof config
        expect(masked.items[0]!.token).toBe(HOOK_SECRET_MASK)
        expect(masked.items[0]!.name).toBe('a')
        expect(masked.items[1]!.nested.password).toBe(HOOK_SECRET_MASK)
    })
})

describe('mergeHookSecrets（PUT 保留语义）', () => {
    const existing = {
        type: 'WPush',
        config: {
            WPUSH_TOKEN: 'old-token',
            DISCORD_WEBHOOK: 'https://discord.com/api/webhooks/1/old',
            NTFY_AUTH: 'Basic old',
            EMAIL_PASS: 'old-pass',
            EMAIL_HOST: 'smtp.example.com',
        },
        remoteForwardKey: 'old-forward-key',
        custom: [
            { name: 'a', token: 'array-token-a' },
            { name: 'b', secret: 'array-secret-b' },
        ],
    }

    it('掩码、空字符串与缺失的敏感字段保留已存密钥', () => {
        const incoming = {
            type: 'WPush',
            config: {
                WPUSH_TOKEN: HOOK_SECRET_MASK,
                DISCORD_WEBHOOK: HOOK_SECRET_MASK,
                NTFY_AUTH: '',
                EMAIL_PASS: '',
                EMAIL_HOST: 'smtp2.example.com',
            },
            // remoteForwardKey 缺失
            custom: [
                { name: 'a2', token: HOOK_SECRET_MASK },
                { name: 'b2', secret: '' },
            ],
        }
        const merged = mergeHookSecrets('notification', incoming, existing) as typeof existing
        expect(merged.config.WPUSH_TOKEN).toBe('old-token')
        expect(merged.config.EMAIL_PASS).toBe('old-pass')
        expect(merged.config.DISCORD_WEBHOOK).toBe('https://discord.com/api/webhooks/1/old')
        expect(merged.config.NTFY_AUTH).toBe('Basic old')
        expect(merged.config.EMAIL_HOST).toBe('smtp2.example.com')
        expect(merged.remoteForwardKey).toBe('old-forward-key')
        expect(merged.custom[0]!.name).toBe('a2')
        expect(merged.custom[0]!.token).toBe('array-token-a')
        expect(merged.custom[1]!.name).toBe('b2')
        expect(merged.custom[1]!.secret).toBe('array-secret-b')
    })

    it('输入新值才替换已存密钥', () => {
        const incoming = {
            type: 'WPush',
            config: {
                WPUSH_TOKEN: 'new-token',
                EMAIL_PASS: 'new-pass',
                EMAIL_HOST: 'smtp.example.com',
            },
            remoteForwardKey: 'new-forward-key',
            custom: [{ name: 'a', token: 'new-array-token' }],
        }
        const merged = mergeHookSecrets('notification', incoming, existing) as typeof existing
        expect(merged.config.WPUSH_TOKEN).toBe('new-token')
        expect(merged.config.EMAIL_PASS).toBe('new-pass')
        expect(merged.remoteForwardKey).toBe('new-forward-key')
        expect(merged.custom[0]!.token).toBe('new-array-token')
    })

    it('不修改入参，且 restoreHookSecrets 为同义别名', () => {
        const incoming = { config: { WPUSH_TOKEN: HOOK_SECRET_MASK } }
        const merged = mergeHookSecrets('notification', incoming, existing) as typeof existing
        expect(merged.config.WPUSH_TOKEN).toBe('old-token')
        expect(incoming.config.WPUSH_TOKEN).toBe(HOOK_SECRET_MASK)
        expect(restoreHookSecrets('notification', incoming, existing)).toEqual(merged)
    })
})
