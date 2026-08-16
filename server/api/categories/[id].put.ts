import { defineEventHandler } from 'h3'
import { getDataSource } from '@/server/database'
import { Category } from '@/server/entities/category.entity'
import { requireAuth } from '@/server/utils/session'
import { validateRequest } from '@/server/utils/validate'
import { successResponse } from '@/server/utils/api-response'
import { Errors } from '@/server/utils/errors'
import { idParamSchema, updateCategorySchema } from '@/server/schemas/rss'

/**
 * 更新分类（用户隔离；名称唯一性排除自身）
 *
 * PUT /api/categories/:id
 */
export default defineEventHandler(async (event) => {
    const user = await requireAuth(event)
    const params = await validateRequest(event, idParamSchema, 'params')
    const body = await validateRequest(event, updateCategorySchema, 'body')

    const dataSource = await getDataSource()
    const repository = dataSource.getRepository(Category)

    const category = await repository.findOneBy({ id: params.id, userId: user.id })
    if (!category) {
        throw Errors.notFound('分类')
    }

    if (body.name && body.name !== category.name) {
        const existing = await repository.findOneBy({ userId: user.id, name: body.name })
        if (existing && existing.id !== params.id) {
            throw Errors.conflict('同名分类')
        }
    }

    Object.assign(category, body)
    const updated = await repository.save(category)
    return successResponse(updated, '更新成功')
})
