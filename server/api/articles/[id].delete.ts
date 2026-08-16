import { defineEventHandler } from 'h3'
import { getDataSource } from '@/server/database'
import { Article } from '@/server/entities/article.entity'
import { requireAuth } from '@/server/utils/session'
import { validateRequest } from '@/server/utils/validate'
import { successResponse } from '@/server/utils/api-response'
import { Errors } from '@/server/utils/errors'
import { idParamSchema } from '@/server/schemas/rss'

/**
 * 删除文章（用户隔离）
 *
 * DELETE /api/articles/:id
 */
export default defineEventHandler(async (event) => {
    const user = await requireAuth(event)
    const params = await validateRequest(event, idParamSchema, 'params')

    const dataSource = await getDataSource()
    const repository = dataSource.getRepository(Article)
    const article = await repository.findOneBy({ id: params.id, userId: user.id })
    if (!article) {
        throw Errors.notFound('文章')
    }

    await repository.delete(article.id)
    return successResponse({ id: article.id }, '删除成功')
})
