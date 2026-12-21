import { defineEventHandler } from 'h3'
import { getDataSource } from '@/server/database'
import { ProxyConfig } from '@/server/entities/proxy-config.entity'
import { requireAuth } from '@/server/utils/session'
import { validateRequest } from '@/server/utils/validate'
import { successResponse } from '@/server/utils/api-response'
import { Errors } from '@/server/utils/errors'
import { feedPreviewSchema } from '@/server/schemas/rss'
import { fetchUrl } from '@/lib/rss/fetcher'
import { logger } from '@/server/utils/logger'
import { parseFeed } from '@/lib/rss/parser'

const MAX_FEED_XML_LENGTH = 5 * 1024 * 1024

/**
 * 订阅源快速添加预览（不落库）
 *
 * POST /api/feeds/preview  body: { url, proxyConfigId? }
 */
export default defineEventHandler(async (event) => {
    const user = await requireAuth(event)
    const body = await validateRequest(event, feedPreviewSchema, 'body')

    let proxyUrl: string | null = null
    if (body.proxyConfigId) {
        const dataSource = await getDataSource()
        const proxy = await dataSource.getRepository(ProxyConfig).findOneBy({ id: body.proxyConfigId, userId: user.id })
        if (!proxy) {
            throw Errors.badRequest('代理配置不存在')
        }
        proxyUrl = proxy.url
    }

    let xml: string
    try {
        xml = await fetchUrl(body.url, { proxyUrl, timeoutMs: 15000, maxBytes: MAX_FEED_XML_LENGTH })
    } catch (error: unknown) {
        logger.warn(`订阅源预览拉取失败（${body.url}）: ${error instanceof Error ? error.message : '未知错误'}`)
        throw Errors.badRequest('无法获取订阅源')
    }
    if (xml.length > MAX_FEED_XML_LENGTH) {
        throw Errors.badRequest('订阅源体积超过限制')
    }

    try {
        const parsed = await parseFeed(xml)
        return successResponse({
            url: body.url,
            title: parsed.title ?? '',
            description: parsed.description ?? '',
            link: parsed.link ?? '',
            imageUrl: parsed.imageUrl ?? '',
            itemCount: parsed.items.length,
            latestItems: parsed.items.slice(0, 5).map((item) => ({
                title: item.title ?? '',
                link: item.link ?? '',
                pubDate: item.pubDate ?? null,
            })),
        }, '预览成功')
    } catch (error: unknown) {
        logger.warn(`订阅源预览解析失败（${body.url}）: ${error instanceof Error ? error.message : '解析失败'}`)
        throw Errors.badRequest('无法解析订阅源')
    }
})
