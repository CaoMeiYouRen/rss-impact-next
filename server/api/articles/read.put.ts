import { defineEventHandler } from 'h3'
import { In } from 'typeorm'
import { getDataSource } from '@/server/database'
import { Article } from '@/server/entities/article.entity'
import { requireAuth } from '@/server/utils/session'
import { validateRequest } from '@/server/utils/validate'
import { successResponse } from '@/server/utils/api-response'
import { batchUpdateArticleReadSchema } from '@/server/schemas/rss'

/**
 * 批量标记已读/未读（用户隔离）
 *
 * PUT /api/articles/read  body: { ids: string[], isRead?: boolean }（默认 true）
 */
export default defineEventHandler(async (event) => {
    const user = await requireAuth(event)
    const body = await validateRequest(event, batchUpdateArticleReadSchema, 'body')

    const dataSource = await getDataSource()
    const repository = dataSource.getRepository(Article)
    const result = await repository.update(
        { id: In(body.ids), userId: user.id },
        { isRead: body.isRead ?? true },
    )
    return successResponse({
        updatedCount: result.affected ?? 0,
        isRead: body.isRead ?? true,
    }, '更新成功')
})
