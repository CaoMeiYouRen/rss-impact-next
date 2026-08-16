import { defineEventHandler } from 'h3'
import { getDataSource } from '@/server/database'
import { Category } from '@/server/entities/category.entity'
import { requireAuth } from '@/server/utils/session'
import { validateRequest } from '@/server/utils/validate'
import { successResponse } from '@/server/utils/api-response'
import { Errors } from '@/server/utils/errors'
import { idParamSchema } from '@/server/schemas/rss'

/**
 * 分类详情（用户隔离）
 *
 * GET /api/categories/:id
 */
export default defineEventHandler(async (event) => {
    const user = await requireAuth(event)
    const params = await validateRequest(event, idParamSchema, 'params')

    const dataSource = await getDataSource()
    const repository = dataSource.getRepository(Category)
    const category = await repository.findOneBy({ id: params.id, userId: user.id })
    if (!category) {
        throw Errors.notFound('分类')
    }
    return successResponse(category, '查询成功')
})
