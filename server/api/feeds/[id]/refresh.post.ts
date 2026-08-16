import { defineEventHandler } from 'h3'
import { getDataSource } from '@/server/database'
import { Feed } from '@/server/entities/feed.entity'
import { requireAuth } from '@/server/utils/session'
import { validateRequest } from '@/server/utils/validate'
import { successResponse } from '@/server/utils/api-response'
import { Errors } from '@/server/utils/errors'
import { idParamSchema } from '@/server/schemas/rss'
import { FeedFetchService } from '@/server/services/feed-fetch.service'

/**
 * 手动刷新订阅源（用户隔离；in-flight 锁防并发重复入库）
 *
 * POST /api/feeds/:id/refresh
 */
export default defineEventHandler(async (event) => {
    const user = await requireAuth(event)
    const params = await validateRequest(event, idParamSchema, 'params')

    const dataSource = await getDataSource()
    const repository = dataSource.getRepository(Feed)
    const feed = await repository.findOneBy({ id: params.id, userId: user.id })
    if (!feed) {
        throw Errors.notFound('订阅源')
    }

    const fetchService = new FeedFetchService()
    const result = await fetchService.fetchFeed(feed)
    if (!result.ok) {
        throw Errors.badRequest(`抓取失败：${result.error ?? '未知错误'}`)
    }
    return successResponse({
        id: feed.id,
        newArticleCount: result.newArticleCount,
        skippedCount: result.skippedCount,
    }, '刷新成功')
})
