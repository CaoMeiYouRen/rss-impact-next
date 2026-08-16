import { defineEventHandler } from 'h3'
import { getDataSource } from '@/server/database'
import { Feed } from '@/server/entities/feed.entity'
import { requireAuth } from '@/server/utils/session'
import { validateRequest } from '@/server/utils/validate'
import { paginatedResponse } from '@/server/utils/api-response'
import { feedQuerySchema } from '@/server/schemas/rss'

/**
 * 订阅源列表（分页，用户隔离）
 *
 * GET /api/feeds?page=1&limit=20&categoryId=xxx
 */
export default defineEventHandler(async (event) => {
    const user = await requireAuth(event)
    const query = await validateRequest(event, feedQuerySchema, 'query')

    const dataSource = await getDataSource()
    const repository = dataSource.getRepository(Feed)
    const where: Record<string, unknown> = { userId: user.id }
    if (query.categoryId) {
        where.categoryId = query.categoryId
    }

    const [items, total] = await repository.findAndCount({
        where,
        order: { createdAt: 'DESC' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
    })
    return paginatedResponse(items, total, query.page, query.limit, '查询成功')
})
