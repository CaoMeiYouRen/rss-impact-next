import { defineEventHandler } from 'h3'
import { getDataSource } from '@/server/database'
import { Category } from '@/server/entities/category.entity'
import { requireAuth } from '@/server/utils/session'
import { successResponse } from '@/server/utils/api-response'

/**
 * 分类列表（用户隔离，全量返回）
 *
 * GET /api/categories
 */
export default defineEventHandler(async (event) => {
    const user = await requireAuth(event)
    const dataSource = await getDataSource()
    const repository = dataSource.getRepository(Category)
    const categories = await repository.find({
        where: { userId: user.id },
        order: { createdAt: 'DESC' },
    })
    return successResponse(categories, '查询成功')
})
