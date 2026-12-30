import { defineEventHandler } from 'h3'
import { Like } from 'typeorm'
import { getDataSource } from '@/server/database'
import { Article } from '@/server/entities/article.entity'
import { requireAuth } from '@/server/utils/session'
import { validateRequest } from '@/server/utils/validate'
import { paginatedResponse } from '@/server/utils/api-response'
import { articleQuerySchema } from '@/server/schemas/rss'

/**
 * 文章列表（分页，用户隔离；列表不返回 content 大字段，详情接口提供）
 *
 * GET /api/articles?page=1&limit=20&feedId=xxx&isRead=false&keyword=xxx
 */
export default defineEventHandler(async (event) => {
    const user = await requireAuth(event)
    const query = await validateRequest(event, articleQuerySchema, 'query')

    const dataSource = await getDataSource()
    const repository = dataSource.getRepository(Article)
    const where: Record<string, unknown> = { userId: user.id }
    if (query.feedId) {
        where.feedId = query.feedId
    }
    if (query.isRead !== undefined) {
        where.isRead = query.isRead
    }
    if (query.keyword) {
        // 注：TypeORM Like 无 ESCAPE 子句支持，keyword 中的 %/_ 按通配符语义处理（参数化已防注入）
        where.title = Like(`%${query.keyword}%`)
    }

    const [items, total] = await repository.findAndCount({
        where,
        select: {
            id: true,
            feedId: true,
            guid: true,
            link: true,
            title: true,
            contentSnippet: true,
            summary: true,
            pubDate: true,
            author: true,
            categories: true,
            enclosureUrl: true,
            fullTextStatus: true,
            fullTextSource: true,
            fullTextScore: true,
            isRead: true,
            createdAt: true,
            updatedAt: true,
        },
        order: { pubDate: 'DESC' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
    })
    return paginatedResponse(items, total, query.page, query.limit, '查询成功')
})
