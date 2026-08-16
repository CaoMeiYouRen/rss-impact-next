import { defineEventHandler } from 'h3'
import { getDataSource } from '@/server/database'
import { Article } from '@/server/entities/article.entity'
import { requireAuth } from '@/server/utils/session'
import { validateRequest } from '@/server/utils/validate'
import { successResponse } from '@/server/utils/api-response'
import { Errors } from '@/server/utils/errors'
import { idParamSchema, updateArticleReadSchema } from '@/server/schemas/rss'

/**
 * 标记文章已读/未读（用户隔离）
 *
 * PUT /api/articles/:id/read  body: { isRead?: boolean }（默认 true）
 */
export default defineEventHandler(async (event) => {
    const user = await requireAuth(event)
    const params = await validateRequest(event, idParamSchema, 'params')
    const body = await validateRequest(event, updateArticleReadSchema, 'body')

    const dataSource = await getDataSource()
    const repository = dataSource.getRepository(Article)
    const article = await repository.findOneBy({ id: params.id, userId: user.id })
    if (!article) {
        throw Errors.notFound('文章')
    }

    article.isRead = body.isRead ?? true
    const updated = await repository.save(article)
    return successResponse({ id: updated.id, isRead: updated.isRead }, '更新成功')
})
