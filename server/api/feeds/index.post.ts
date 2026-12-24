import { defineEventHandler } from 'h3'
import { getDataSource } from '@/server/database'
import { Feed } from '@/server/entities/feed.entity'
import { Category } from '@/server/entities/category.entity'
import { ProxyConfig } from '@/server/entities/proxy-config.entity'
import { requireAuth } from '@/server/utils/session'
import { validateRequest } from '@/server/utils/validate'
import { successResponse } from '@/server/utils/api-response'
import { Errors } from '@/server/utils/errors'
import { logger } from '@/server/utils/logger'
import { createFeedSchema } from '@/server/schemas/rss'
import { FeedFetchService } from '@/server/services/feed-fetch.service'
import { assertFeedQuota, resolveMaxFeedsPerUser, withFeedQuotaLock } from '@/server/services/feed-quota.service'
import { RSS_CRON_DEFAULT } from '@/lib/rss/constants'
import { sanitizeLogText } from '@/server/utils/log-sanitize'

/**
 * 创建订阅源
 *
 * POST /api/feeds
 * 对齐旧版：同用户下 URL 唯一；创建后若启用则立即抓取一次（失败仅记录状态，不阻断创建）
 * 安全：categoryId/proxyConfigId 必须归属当前用户（防跨用户引用泄露代理凭据）
 */
export default defineEventHandler(async (event) => {
    const user = await requireAuth(event)
    const body = await validateRequest(event, createFeedSchema, 'body')

    const dataSource = await getDataSource()
    const repository = dataSource.getRepository(Feed)

    // 与 OPML 导入共用每用户订阅配额与同进程串行化（避免直接创建绕过配额）
    const feed = await withFeedQuotaLock(user.id, async () => {
        // URL 唯一（用户隔离）
        const existing = await repository.findOneBy({ userId: user.id, url: body.url })
        if (existing) {
            throw Errors.conflict('相同 URL 的订阅源')
        }
        const existingCount = await repository.count({ where: { userId: user.id } })
        assertFeedQuota(existingCount, 1, resolveMaxFeedsPerUser())

        // 引用归属校验：分类与代理配置必须属于当前用户
        if (body.categoryId) {
            const category = await dataSource.getRepository(Category).findOneBy({ id: body.categoryId, userId: user.id })
            if (!category) {
                throw Errors.badRequest('分类不存在')
            }
        }
        if (body.proxyConfigId) {
            const proxyConfig = await dataSource.getRepository(ProxyConfig).findOneBy({ id: body.proxyConfigId, userId: user.id })
            if (!proxyConfig) {
                throw Errors.badRequest('代理配置不存在')
            }
        }

        return repository.save(repository.create({
            ...body,
            userId: user.id,
            title: body.title ?? '',
            cron: body.cron ?? RSS_CRON_DEFAULT,
            isEnabled: body.isEnabled ?? true,
        }))
    })

    // 启用时立即抓取一次（对齐旧版 quickCreate 行为；失败记录 lastError 状态，不阻断创建）
    if (feed.isEnabled) {
        const fetchService = new FeedFetchService()
        const result = await fetchService.fetchFeed(feed)
        logger.info(`订阅源创建后首次抓取完成（${sanitizeLogText(feed.title ?? feed.url, 256)}）: 新增 ${result.newArticleCount} 篇`)
    }

    // 重新查询以返回抓取后更新的采集状态（lastFetchedAt 等）
    const fresh = await repository.findOneBy({ id: feed.id })
    return successResponse(fresh, '创建成功')
})
