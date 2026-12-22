/**
 * 通知推送包装（push-all-in-one 本地 / push-all-in-cloud 远程）
 *
 * - 移植旧版 runPushAllInOne 的渠道特化（Markdown/OneBot/钉钉/企业微信/PushDeer/PushPlus）
 * - Telegram/Discord 代理设置与代理解析校验
 * - 发送前对 config/option 中的 URL 递归做 SSRF 校验（Hook 独立策略），
 *   CustomEmail 的 SMTP 主机单独校验；日志只记录 type/configKeys，不打印密钥
 */
import { runPushAllInOne as $runPushAllInOne } from 'push-all-in-one'
import type { NotificationHookConfig } from '@/lib/hooks/types'
import { mdToCqcode } from '@/lib/hooks/article-format'
import { outboundRequest } from '@/lib/outbound/request'
import {
    assertSafeHostname,
    assertSafeProxyUrl,
    assertSafeUrlsInValue,
} from '@/lib/outbound/url-guard'
import { logger } from '@/server/utils/logger'

const BLOCKED_DINGTALK_DOMAINS = ['kisssub.org']
const LINK_REGEX = /https?:\/\/[-A-Za-z0-9+&@#/%?=~_|!:,.;]+[-A-Za-z0-9+&@#/%=~_|]/gi

function cloneRecord<T extends Record<string, unknown> | undefined>(value: T): Record<string, unknown> {
    return { ...(value ?? {}) }
}

function isProxyConfigKey(key: string): boolean {
    const normalized = key
        .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
        .toLowerCase()
    return /(?:^|_)proxy(?:$|_)/.test(normalized)
}

/**
 * 本地/远程通知统一入口（保持旧版函数名与参数顺序）
 */
export async function runPushAllInOne(
    title: string,
    desp: string,
    pushConfig: NotificationHookConfig,
    proxyUrl?: string | null,
): Promise<unknown> {
    const { isMarkdown, type, isRemotePush } = pushConfig
    const config = cloneRecord(pushConfig.config)
    const option = cloneRecord(pushConfig.option)
    // 不记录正文、令牌与代理凭据，只保留排查所需的元信息
    logger.debug('runPushAllInOne: %o', {
        type,
        isMarkdown,
        isRemotePush,
        configKeys: Object.keys(config),
        optionKeys: Object.keys(option),
    })
    if (isMarkdown) {
        if (type === 'OneBot') {
            desp = mdToCqcode(desp).replace(/(\n[\s|\t]*\r*\n)/g, '\n')
        } else if (['Dingtalk', 'WechatRobot', 'WechatApp'].includes(type)) {
            option.msgtype = 'markdown'
        } else if (type === 'PushDeer') {
            option.type = 'markdown'
        } else if (type === 'PushPlus') {
            option.template = 'markdown'
        }
    }
    if (type === 'Dingtalk') {
        // 处理 URL 可能会被风控的问题，例如 kisssub.org
        const links = desp.match(LINK_REGEX)
        if (links?.length) {
            for (const link of links) {
                try {
                    const url = new URL(link)
                    if (BLOCKED_DINGTALK_DOMAINS.some((domain) => url.hostname === domain || url.hostname.endsWith(`.${domain}`))) {
                        desp = desp.replace(link, link.replaceAll('.', '\u200d.\u200d'))
                    }
                } catch {
                    // 无效 URL 跳过
                }
            }
        }
    }
    if (['Telegram', 'Discord'].includes(type) && proxyUrl) {
        config.PROXY_URL = proxyUrl
    }
    if (proxyUrl) {
        await assertSafeProxyUrl(proxyUrl, { resolve: true })
    }

    // 第三方库会自行发起请求，发送前校验配置中的 URL 与 SMTP 主机
    if (type === 'CustomEmail') {
        const emailHost = (config as { EMAIL_HOST?: unknown }).EMAIL_HOST
        if (typeof emailHost === 'string' && emailHost.trim()) {
            await assertSafeHostname(emailHost)
        }
    }
    await assertSafeUrlsInValue(config, { resolve: true, proxyKeyMatcher: isProxyConfigKey })
    await assertSafeUrlsInValue(option, { resolve: true, proxyKeyMatcher: isProxyConfigKey })

    if (isRemotePush) {
        return runPushAllInCloud(title, desp, {
            ...pushConfig,
            type,
            config,
            option,
        }, proxyUrl)
    }
    return $runPushAllInOne(title, desp, {
        type,
        config,
        option,
    } as unknown as Parameters<typeof $runPushAllInOne>[2])
}

/** 远程推送：POST {remotePushUrl}/forward，携带 AUTH_FORWARD_KEY */
export async function runPushAllInCloud(
    title: string,
    desp: string,
    pushConfig: NotificationHookConfig,
    proxyUrl?: string | null,
): Promise<unknown> {
    const { remotePushUrl, remoteForwardKey, type, config, option } = pushConfig
    if (!remotePushUrl) {
        throw new Error('未配置远程推送地址')
    }
    const url = new URL(remotePushUrl)
    url.pathname = '/forward'
    const response = await outboundRequest({
        url: url.toString(),
        method: 'POST',
        headers: {
            'content-type': 'application/json',
            ...(remoteForwardKey ? { AUTH_FORWARD_KEY: remoteForwardKey } : {}),
        },
        data: {
            title,
            desp,
            type,
            config,
            option,
        },
        timeoutMs: 60 * 1000,
        proxyUrl,
        responseType: 'auto',
    })
    return {
        status: response.status,
        statusText: response.statusText,
        headers: response.headers,
        data: response.data,
    }
}
