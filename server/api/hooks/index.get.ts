import { defineEventHandler } from 'h3'
import { requireAuth } from '@/server/utils/session'
import { validateRequest } from '@/server/utils/validate'
import { paginatedResponse } from '@/server/utils/api-response'
import { hookQuerySchema } from '@/server/schemas/hooks'
import { HookCrudService } from '@/server/services/hook-crud.service'

/**
 * Hook 列表（分页/筛选，用户隔离；列表不回传 config 减少敏感信息暴露）
 */
export default defineEventHandler(async (event) => {
    const user = await requireAuth(event)
    const query = await validateRequest(event, hookQuerySchema, 'query')
    const service = new HookCrudService()
    const result = await service.listByUser(user.id, query)
    return paginatedResponse(result.items, result.total, query.page, query.limit, '查询成功')
})
