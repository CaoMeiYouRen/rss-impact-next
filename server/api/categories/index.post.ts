import { defineEventHandler } from 'h3'
import { getDataSource } from '@/server/database'
import { Category } from '@/server/entities/category.entity'
import { requireAuth } from '@/server/utils/session'
import { validateRequest } from '@/server/utils/validate'
import { successResponse } from '@/server/utils/api-response'
import { Errors } from '@/server/utils/errors'
import { createCategorySchema } from '@/server/schemas/rss'

/**
 * 创建分类（用户隔离；同用户下名称唯一）
 *
 * POST /api/categories
 */
export default defineEventHandler(async (event) => {
    const user = await requireAuth(event)
    const body = await validateRequest(event, createCategorySchema, 'body')

    const dataSource = await getDataSource()
    const repository = dataSource.getRepository(Category)

    const existing = await repository.findOneBy({ userId: user.id, name: body.name })
    if (existing) {
        throw Errors.conflict('同名分类')
    }

    const category = await repository.save(repository.create({
        ...body,
        userId: user.id,
        description: body.description ?? null,
    }))
    return successResponse(category, '创建成功')
})
