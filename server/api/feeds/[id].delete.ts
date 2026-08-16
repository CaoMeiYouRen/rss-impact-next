import { defineEventHandler } from 'h3'
import { getDataSource } from '@/server/database'
import { Feed } from '@/server/entities/feed.entity'
import { requireAuth } from '@/server/utils/session'
import { validateRequest } from '@/server/utils/validate'
import { successResponse } from '@/server/utils/api-response'
import { Errors } from '@/server/utils/errors'
import { idParamSchema } from '@/server/schemas/rss'

/**
 * 删除订阅源（用户隔离；级联删除其文章）
 *
 * DELETE /api/feeds/:id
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

    await repository.delete(feed.id)
    return successResponse({ id: feed.id }, '删除成功')
})
