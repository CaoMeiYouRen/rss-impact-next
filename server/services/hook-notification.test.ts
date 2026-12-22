import { createServer, type Server } from 'node:http'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { runPushAllInOne } from './hook-notification'
import type { NotificationHookConfig } from '@/lib/hooks/types'
import { SsrfBlockedError } from '@/lib/outbound/url-guard'

const { pushMock } = vi.hoisted(() => ({
    pushMock: vi.fn(),
}))

vi.mock('push-all-in-one', () => ({
    runPushAllInOne: pushMock,
}))

const ENV_KEYS = ['SSRF_GUARD_ENABLED', 'SSRF_ALLOW_PRIVATE_NETWORK', 'SSRF_ALLOWED_CIDRS', 'SSRF_BLOCKED_CIDRS'] as const
let savedEnv: Record<string, string | undefined> = {}

function baseConfig(overrides: Partial<NotificationHookConfig> = {}): NotificationHookConfig {
    return {
        type: 'Telegram',
        config: {},
        option: {},
        isMarkdown: false,
        isRemotePush: false,
        ...overrides,
    }
}

beforeEach(() => {
    savedEnv = {}
    for (const key of ENV_KEYS) {
        savedEnv[key] = process.env[key]
        delete process.env[key]
    }
    pushMock.mockReset()
})

afterEach(() => {
    for (const key of ENV_KEYS) {
        const value = savedEnv[key]
        if (value === undefined) {
            delete process.env[key]
        } else {
            process.env[key] = value
        }
    }
})

describe('通知推送包装（本地）', () => {
    it('本地推送调用 push-all-in-one，并校验配置中的代理字段（默认拒绝私网代理）', async () => {
        pushMock.mockResolvedValue({ status: 200, data: 'ok', headers: {} })
        await runPushAllInOne('title', 'desp', baseConfig({
            type: 'Telegram',
            config: { BOT_TOKEN: 'token' },
        }))
        expect(pushMock).toHaveBeenCalledWith('title', 'desp', {
            type: 'Telegram',
            config: { BOT_TOKEN: 'token' },
            option: {},
        })

        pushMock.mockClear()
        await expect(runPushAllInOne('title', 'desp', baseConfig({
            type: 'Telegram',
            config: { PROXY_URL: 'http://127.0.0.1:7890/', BOT_TOKEN: 'token' },
        }))).rejects.toBeInstanceOf(SsrfBlockedError)
        expect(pushMock).not.toHaveBeenCalled()

        process.env.SSRF_ALLOW_PRIVATE_NETWORK = 'true'
        await runPushAllInOne('title', 'desp', baseConfig({
            type: 'Telegram',
            config: { PROXY_URL: 'http://127.0.0.1:7890/', BOT_TOKEN: 'token' },
        }))
        expect(pushMock).toHaveBeenCalledWith('title', 'desp', {
            type: 'Telegram',
            config: { PROXY_URL: 'http://127.0.0.1:7890/', BOT_TOKEN: 'token' },
            option: {},
        })

        pushMock.mockClear()
        await expect(runPushAllInOne('title', 'desp', baseConfig({
            type: 'Discord',
            config: { PROXY_URL: 'http://169.254.169.254:80', DISCORD_WEBHOOK: 'https://8.8.8.8/hook' },
        }))).rejects.toBeInstanceOf(SsrfBlockedError)
        expect(pushMock).not.toHaveBeenCalled()
    })

    it('阻断配置中的内网 URL（SSRF 独立口径）', async () => {
        await expect(runPushAllInOne('title', 'desp', baseConfig({
            type: 'Webhook',
            config: { WEBHOOK_URL: 'http://127.0.0.1:3000/' },
        }))).rejects.toBeInstanceOf(SsrfBlockedError)
        expect(pushMock).not.toHaveBeenCalled()
    })

    it('阻断 CustomEmail 内网 SMTP 主机，公网 IP 主机放行', async () => {
        await expect(runPushAllInOne('title', 'desp', baseConfig({
            type: 'CustomEmail',
            config: { EMAIL_HOST: '127.0.0.1', EMAIL_PORT: 465 },
        }))).rejects.toBeInstanceOf(SsrfBlockedError)
        expect(pushMock).not.toHaveBeenCalled()

        pushMock.mockResolvedValue({ status: 200, data: 'ok' })
        await runPushAllInOne('title', 'desp', baseConfig({
            type: 'CustomEmail',
            config: { EMAIL_HOST: '8.8.8.8', EMAIL_PORT: 465 },
        }))
        expect(pushMock).toHaveBeenCalled()
    })

    it('显式 proxyUrl 走代理 SSRF 校验（默认拒绝内网代理）', async () => {
        await expect(runPushAllInOne('title', 'desp', baseConfig({
            type: 'Telegram',
            config: { BOT_TOKEN: 'token' },
        }), 'http://127.0.0.1:7890')).rejects.toBeInstanceOf(SsrfBlockedError)
        expect(pushMock).not.toHaveBeenCalled()
    })

    it('Markdown 渠道选项特化：Dingtalk msgtype / PushPlus template / OneBot CQ 码', async () => {
        pushMock.mockResolvedValue({ status: 200, data: 'ok' })
        const dingtalk = baseConfig({
            type: 'Dingtalk',
            isMarkdown: true,
            config: { WEBHOOK_URL: 'https://8.8.8.8/robot' },
            option: {},
        })
        await runPushAllInOne('title', 'desp', dingtalk)
        expect(pushMock).toHaveBeenLastCalledWith('title', 'desp', expect.objectContaining({
            type: 'Dingtalk',
            option: { msgtype: 'markdown' },
        }))
        // 不修改调用方对象
        expect(dingtalk.option).toEqual({})

        pushMock.mockClear()
        await runPushAllInOne('title', 'desp', baseConfig({
            type: 'PushPlus',
            isMarkdown: true,
            option: {},
        }))
        expect(pushMock).toHaveBeenLastCalledWith('title', 'desp', expect.objectContaining({
            option: { template: 'markdown' },
        }))

        pushMock.mockClear()
        await runPushAllInOne('title', '![图](https://example.com/a.png)', baseConfig({
            type: 'OneBot',
            isMarkdown: true,
            option: {},
        }))
        expect(pushMock.mock.calls[0]?.[1]).toContain('[CQ:image,file=https://example.com/a.png,cache=0]')
    })
})

describe('远程推送', () => {
    let server: Server
    let baseUrl: string

    beforeEach(async () => {
        server = createServer((req, res) => {
            const chunks: Buffer[] = []
            req.on('data', (chunk: Buffer) => chunks.push(Buffer.from(chunk)))
            req.on('end', () => {
                res.writeHead(200, { 'content-type': 'application/json' })
                res.end(JSON.stringify({
                    method: req.method,
                    url: req.url,
                    auth: req.headers.auth_forward_key,
                    body: JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') as unknown,
                }))
            })
        })
        await new Promise<void>((resolve) => {
            server.listen(0, '127.0.0.1', () => resolve())
        })
        const address = server.address()
        const port = typeof address === 'object' && address ? address.port : 0
        baseUrl = `http://127.0.0.1:${port}`
    })

    afterEach(async () => {
        server.closeAllConnections?.()
        await new Promise<void>((resolve) => server.close(() => resolve()))
    })

    it('POST /forward 并携带 AUTH_FORWARD_KEY，受 Hook SSRF 策略约束', async () => {
        const config = baseConfig({
            type: 'Telegram',
            isRemotePush: true,
            remotePushUrl: `${baseUrl}/base`,
            remoteForwardKey: 'forward-key',
            config: { BOT_TOKEN: 'token' },
            option: { chat_id: '1' },
        })
        // 默认拦截私网远程地址
        await expect(runPushAllInOne('title', 'desp', config)).rejects.toBeInstanceOf(SsrfBlockedError)

        // 配置中的私网代理同样受 Hook SSRF 策略约束
        await expect(runPushAllInOne('title', 'desp', {
            ...config,
            config: { BOT_TOKEN: 'token', PROXY_URL: 'http://127.0.0.1:7890/' },
        })).rejects.toBeInstanceOf(SsrfBlockedError)

        process.env.SSRF_ALLOW_PRIVATE_NETWORK = 'true'
        const result = await runPushAllInOne('title', 'desp', config) as {
            status: number
            statusText: string
            headers: Record<string, unknown>
            data: {
                method: string
                url: string
                auth: string
                body: Record<string, unknown>
            }
        }
        expect(result.status).toBe(200)
        expect(result.statusText).toBe('OK')
        expect(result.headers['content-type']).toBe('application/json')
        expect(result.data.method).toBe('POST')
        expect(result.data.url).toBe('/forward')
        expect(result.data.auth).toBe('forward-key')
        expect(result.data.body).toEqual({
            title: 'title',
            desp: 'desp',
            type: 'Telegram',
            config: { BOT_TOKEN: 'token' },
            option: { chat_id: '1' },
        })
    })
})
