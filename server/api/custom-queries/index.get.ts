import { defineEventHandler } from 'h3'
import { requireAuth } from '@/server/utils/session'
import { validateRequest } from '@/server/utils/validate'
import { paginatedResponse } from '@/server/utils/api-response'
import { customQueryQuerySchema } from '@/server/schemas/custom-queries'
import { CustomQueryService } from '@/server/services/custom-query.service'

/** 自定义查询列表（用户隔离；含派生 url 与关联摘要） */
export default defineEventHandler(async (event) => {
    const user = await requireAuth(event)
    const query = await validateRequest(event, customQueryQuerySchema, 'query')
    const service = new CustomQueryService()
    const result = await service.listByUser(user.id, query)
    return paginatedResponse(result.items, result.total, query.page, query.limit, '查询成功')
})
