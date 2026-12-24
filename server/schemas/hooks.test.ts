import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, it, expect } from 'vitest'
import {
    PUSH_TYPE_OPTIONS,
    createHookSchema,
    hookFilterOutSchema,
    hookFilterSchema,
    parseHookConfig,
    updateHookSchema,
} from './hooks'

interface LegacyFixtures {
    notification: Record<string, unknown>
    webhook: Record<string, unknown>
    download: Record<string, unknown>
    bitTorrent: Record<string, unknown>
    aiSummary: Record<string, unknown>
    regular: Record<string, unknown>
}

function loadFixtures(): LegacyFixtures {
    const content = readFileSync(resolve(process.cwd(), 'tests/fixtures/legacy/hook-configs.json'), 'utf8')
    const list = JSON.parse(content) as Record<string, unknown>[]
    const byType = new Map(list.map((item) => [String(item.type), item]))
    return {
        notification: byType.get('notification')!,
        webhook: byType.get('webhook')!,
        download: byType.get('download')!,
        bitTorrent: byType.get('bitTorrent')!,
        aiSummary: byType.get('aiSummary')!,
        regular: byType.get('regular')!,
    }
}

describe('Hook 配置 Schema 与旧配置兼容', () => {
    const fixtures = loadFixtures()

    it('push-all-in-one 渠道选项包含旧版 WPush 与 ServerChanTurbo', () => {
        const values = PUSH_TYPE_OPTIONS.map((item) => item.value)
        expect(values).toContain('WPush')
        expect(values).toContain('ServerChanTurbo')
        expect(PUSH_TYPE_OPTIONS).toHaveLength(18)
    })

    it('6 类旧配置 fixture 均可通过 createHookSchema', () => {
        const types = Object.values(fixtures).map((item) => createHookSchema.parse(item).type)
        expect(types).toEqual(['notification', 'webhook', 'download', 'bitTorrent', 'aiSummary', 'regular'])

        const notification = createHookSchema.parse(fixtures.notification)
        expect(notification.type).toBe('notification')
        if (notification.type === 'notification') {
            expect(notification.config.type).toBe('WPush')
            expect(notification.config.isMarkdown).toBe(true)
            expect(notification.config.remotePushUrl).toBeUndefined()
            expect(notification.filter).toMatchObject({ limit: 20, time: 86400, title: '更新|发布' })
            expect(notification.isReversed).toBe(false)
        }

        const webhook = createHookSchema.parse(fixtures.webhook)
        expect(webhook.type).toBe('webhook')
        if (webhook.type === 'webhook') {
            expect(webhook.config.method).toBe('POST')
            expect(webhook.config.timeout).toBe(60)
            expect(webhook.isReversed).toBe(true)
        }

        const bitTorrent = createHookSchema.parse(fixtures.bitTorrent)
        expect(bitTorrent.type).toBe('bitTorrent')
        if (bitTorrent.type === 'bitTorrent') {
            expect(bitTorrent.config.type).toBe('qBittorrent')
            expect(bitTorrent.config.maxSize).toBe('1 GiB')
            expect(bitTorrent.config.autoRemove).toBe(false)
        }

        const aiSummary = createHookSchema.parse(fixtures.aiSummary)
        expect(aiSummary.type).toBe('aiSummary')
        if (aiSummary.type === 'aiSummary') {
            expect(aiSummary.config.type).toBe('openAI')
            expect(aiSummary.config.action).toBe('generateCategory')
            expect(aiSummary.config.responseFormat).toBe('json_object')
            expect(aiSummary.config.endpoint).toBe('https://api.openai.com/v1')
        }
    })

    it('未知配置字段在解析后保留，避免旧配置静默丢失', () => {
        const notificationFixture = fixtures.notification
        const legacyConfig = notificationFixture.config as Record<string, unknown>
        const parsed = createHookSchema.parse({
            ...notificationFixture,
            config: { ...legacyConfig, legacyProviderOption: 'keep-me' },
        })
        expect(parsed.type).toBe('notification')
        if (parsed.type === 'notification') {
            expect((parsed.config as Record<string, unknown>).legacyProviderOption).toBe('keep-me')
        }

        const filterParsed = hookFilterSchema.parse({ title: 'x', legacyCondition: 'keep' })
        expect((filterParsed as Record<string, unknown>).legacyCondition).toBe('keep')

        const filterOutParsed = hookFilterOutSchema.parse({ author: 'spam', legacyOut: 'keep' })
        expect((filterOutParsed as Record<string, unknown>).legacyOut).toBe('keep')

        const aiFixture = fixtures.aiSummary
        const aiConfig = aiFixture.config as Record<string, unknown>
        const aiParsed = createHookSchema.parse({
            ...aiFixture,
            config: { ...aiConfig, legacyAiOption: 'keep-ai' },
        })
        if (aiParsed.type === 'aiSummary') {
            expect((aiParsed.config as Record<string, unknown>).legacyAiOption).toBe('keep-ai')
        }
    })

    it('省略字段时应用旧版默认值', () => {
        const parsed = createHookSchema.parse({
            name: '最小 Webhook',
            type: 'webhook',
            config: { url: 'https://example.com/hook' },
        })
        expect(parsed.filter).toEqual({})
        expect(parsed.filterout).toEqual({})
        expect(parsed.isReversed).toBe(false)
        if (parsed.type === 'webhook') {
            expect(parsed.config.method).toBe('GET')
            expect(parsed.config.timeout).toBe(60)
        }

        const notification = createHookSchema.parse({
            name: '最小通知',
            type: 'notification',
            config: { type: 'WPush', config: {} },
        })
        if (notification.type === 'notification') {
            expect(notification.config.isMergePush).toBe(false)
            expect(notification.config.isRemotePush).toBe(false)
            expect(notification.config.maxLength).toBe(4096)
            expect(notification.config.remotePushUrl).toBeUndefined()
        }

        const ai = createHookSchema.parse({
            name: '最小 AI',
            type: 'aiSummary',
            config: { type: 'openAI', apiKey: 'example' },
        })
        if (ai.type === 'aiSummary') {
            expect(ai.config.action).toBe('summary')
            expect(ai.config.model).toBe('gpt-3.5-turbo')
            expect(ai.config.endpoint).toBe('https://api.openai.com/v1')
            expect(ai.config.timeout).toBe(120)
            expect(ai.config.temperature).toBe(0)
            expect(ai.config.maxContextLength).toBe(4096)
            expect(ai.config.maxTokens).toBe(2048)
            expect(ai.config.minContentLength).toBe(1024)
            expect(ai.config.isSplit).toBe(true)
            expect(ai.config.isIncludeTitle).toBe(true)
            expect(ai.config.contentType).toBe('text')
            expect(ai.config.responseFormat).toBe('text')
        }
    })

    it('parseHookConfig 可按类型校验并规范化旧版 AI 响应格式', () => {
        const result = parseHookConfig('aiSummary', fixtures.aiSummary.config)
        expect(result.success).toBe(true)
        if (result.success) {
            expect((result.data as Record<string, unknown>).responseFormat).toBe('json_object')
        }
        expect(parseHookConfig('webhook', { url: 'ftp://example.com' }).success).toBe(false)
    })

    it('拒绝非法 Hook 类型、配置不匹配与超限字段', () => {
        const invalidHooks: unknown[] = [
            { name: '未知', type: 'unknown', config: {} },
            { name: '', type: 'webhook', config: { url: 'https://example.com' } },
            { name: '类型不匹配', type: 'webhook', config: fixtures.notification.config },
            { name: '缺少配置', type: 'download', config: {} },
        ]
        for (const value of invalidHooks) {
            expect(createHookSchema.safeParse(value).success).toBe(false)
        }

        const baseNotification = fixtures.notification.config as Record<string, unknown>
        expect(createHookSchema.safeParse({
            name: '非法推送渠道',
            type: 'notification',
            config: { ...baseNotification, type: 'UnknownPush' },
        }).success).toBe(false)
        expect(createHookSchema.safeParse({
            name: '远程缺少地址',
            type: 'notification',
            config: { ...baseNotification, isRemotePush: true, remotePushUrl: '' },
        }).success).toBe(false)
        expect(createHookSchema.safeParse({
            name: '远程地址非法',
            type: 'notification',
            config: { ...baseNotification, isRemotePush: true, remotePushUrl: 'ftp://example.com' },
        }).success).toBe(false)
        expect(createHookSchema.safeParse({
            name: '超长标题',
            type: 'notification',
            config: { ...baseNotification, maxLength: 65536 },
        }).success).toBe(false)

        const baseWebhook = fixtures.webhook.config as Record<string, unknown>
        expect(createHookSchema.safeParse({
            name: '非法方法',
            type: 'webhook',
            config: { ...baseWebhook, method: 'TRACE' },
        }).success).toBe(false)
        expect(createHookSchema.safeParse({
            name: '非法 URL',
            type: 'webhook',
            config: { ...baseWebhook, url: 'http://user:pass@example.com/hook' },
        }).success).toBe(false)
        expect(createHookSchema.safeParse({
            name: '超长数据',
            type: 'webhook',
            config: { ...baseWebhook, data: { value: 'x'.repeat(3000) } },
        }).success).toBe(false)
        expect(createHookSchema.safeParse({
            name: '超时越界',
            type: 'webhook',
            config: { ...baseWebhook, timeout: 3601 },
        }).success).toBe(false)

        expect(createHookSchema.safeParse({
            name: '空后缀',
            type: 'download',
            config: { suffixes: '' },
        }).success).toBe(false)
        expect(createHookSchema.safeParse({
            name: '非法后缀正则',
            type: 'download',
            config: { suffixes: '[' },
        }).success).toBe(false)

        const baseBitTorrent = fixtures.bitTorrent.config as Record<string, unknown>
        expect(createHookSchema.safeParse({
            name: '非法下载器',
            type: 'bitTorrent',
            config: { ...baseBitTorrent, type: 'transmission' },
        }).success).toBe(false)
        expect(createHookSchema.safeParse({
            name: '非法体积',
            type: 'bitTorrent',
            config: { ...baseBitTorrent, maxSize: 'abc' },
        }).success).toBe(false)
        expect(createHookSchema.safeParse({
            name: '空密码',
            type: 'bitTorrent',
            config: { ...baseBitTorrent, password: '' },
        }).success).toBe(false)

        const baseAi = fixtures.aiSummary.config as Record<string, unknown>
        expect(createHookSchema.safeParse({
            name: '缺 key',
            type: 'aiSummary',
            config: { ...baseAi, apiKey: '' },
        }).success).toBe(false)
        expect(createHookSchema.safeParse({
            name: '温度越界',
            type: 'aiSummary',
            config: { ...baseAi, temperature: 1.5 },
        }).success).toBe(false)
        expect(createHookSchema.safeParse({
            name: '端点非法',
            type: 'aiSummary',
            config: { ...baseAi, endpoint: 'javascript:alert(1)' },
        }).success).toBe(false)

        expect(createHookSchema.safeParse({
            name: '空正则',
            type: 'regular',
            config: { contentRegular: '' },
        }).success).toBe(false)
        expect(createHookSchema.safeParse({
            name: '非法正则',
            type: 'regular',
            config: { contentRegular: '[' },
        }).success).toBe(false)
    })

    it('filter/filterout 校验正则、limit、time 与体积格式，并限制整体 JSON 大小', () => {
        expect(hookFilterSchema.safeParse({ title: '[' }).success).toBe(false)
        expect(hookFilterSchema.safeParse({ limit: 0 }).success).toBe(true)
        expect(hookFilterSchema.safeParse({ limit: -1 }).success).toBe(false)
        expect(hookFilterSchema.safeParse({ limit: 1001 }).success).toBe(false)
        expect(hookFilterSchema.safeParse({ time: -1 }).success).toBe(false)
        expect(hookFilterSchema.safeParse({ time: 90 * 24 * 60 * 60 + 1 }).success).toBe(false)
        expect(hookFilterSchema.safeParse({ enclosureLength: 'abc' }).success).toBe(false)
        expect(hookFilterSchema.safeParse({ enclosureLength: '1 GiB' }).success).toBe(true)
        expect(hookFilterSchema.safeParse({
            title: '技术|AI',
            time: 86400,
            enclosureLength: '10 MiB',
        }).success).toBe(true)
        expect(hookFilterSchema.safeParse({ legacyExtra: 'x'.repeat(20000) }).success).toBe(false)
        expect(hookFilterOutSchema.safeParse({ title: '(' }).success).toBe(false)
        expect(hookFilterOutSchema.safeParse({ legacyExtra: 'x'.repeat(20000) }).success).toBe(false)
    })

    it('未知顶层字段过大或 Hook 配置过大时拒绝解析', () => {
        const notificationFixture = fixtures.notification
        const legacyConfig = notificationFixture.config as Record<string, unknown>
        expect(createHookSchema.safeParse({
            ...notificationFixture,
            config: { ...legacyConfig, hugeUnknown: 'x'.repeat(20000) },
        }).success).toBe(false)

        const webhookFixture = fixtures.webhook
        const webhookConfig = webhookFixture.config as Record<string, unknown>
        expect(createHookSchema.safeParse({
            ...webhookFixture,
            config: { ...webhookConfig, hugeUnknown: 'x'.repeat(20000) },
        }).success).toBe(false)
    })

    it('notification maxLength=0 保持旧版默认回退兼容', () => {
        const baseNotification = fixtures.notification.config as Record<string, unknown>
        const parsed = createHookSchema.parse({
            name: '零长度配置',
            type: 'notification',
            config: { ...baseNotification, maxLength: 0 },
        })
        if (parsed.type === 'notification') {
            expect(parsed.config.maxLength).toBe(0)
        }
    })

    it('updateHookSchema 拒绝空对象/未知字段/受保护字段且不注入默认字段', () => {
        expect(updateHookSchema.safeParse({}).success).toBe(false)
        expect(updateHookSchema.safeParse({ key: 'hijack' }).success).toBe(false)
        expect(updateHookSchema.safeParse({ userId: 'victim' }).success).toBe(false)
        expect(updateHookSchema.safeParse({ unknownField: 1 }).success).toBe(false)
        const parsed = updateHookSchema.parse({ name: '新名称', key: 'hijack', userId: 'victim', unknownField: 1 })
        expect(parsed).toEqual({ name: '新名称' })
        const minimal = updateHookSchema.parse({ name: '仅名称' })
        expect(minimal).toEqual({ name: '仅名称' })
        expect(updateHookSchema.safeParse({ feedIds: ['feed-1'] }).success).toBe(true)
        expect(updateHookSchema.safeParse({ isReversed: true }).success).toBe(true)
    })

    it('updateHookSchema 在同时提供 type 与 config 时校验配置匹配，修改类型必须带 config', () => {
        expect(updateHookSchema.safeParse({ type: 'webhook' }).success).toBe(false)
        expect(updateHookSchema.safeParse({
            type: 'webhook',
            config: fixtures.notification.config,
        }).success).toBe(false)
        expect(updateHookSchema.safeParse({
            type: 'notification',
            config: fixtures.notification.config,
        }).success).toBe(true)
        expect(updateHookSchema.safeParse({
            config: { url: 'https://example.com/hook' },
        }).success).toBe(true)
        // 编辑态留空/掩码密钥在合并已存密钥前不应被判为必填缺失
        expect(updateHookSchema.safeParse({
            type: 'aiSummary',
            config: { type: 'openAI', action: 'summary', apiKey: '' },
        }).success).toBe(true)
        expect(updateHookSchema.safeParse({
            type: 'bitTorrent',
            config: { type: 'qBittorrent', baseUrl: 'http://localhost:8080', username: 'admin', password: '' },
        }).success).toBe(true)
    })
})
