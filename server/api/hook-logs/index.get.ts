import { defineEventHandler } from 'h3'
import { requireAuth } from '@/server/utils/session'
import { validateRequest } from '@/server/utils/validate'
import { paginatedResponse } from '@/server/utils/api-response'
import { hookLogQuerySchema } from '@/server/schemas/hooks'
import { HookLogService } from '@/server/services/hook-log.service'

/** Hook 日志列表（只读，用户隔离；摘要不含完整 data/headers） */
export default defineEventHandler(async (event) => {
    const user = await requireAuth(event)
    const query = await validateRequest(event, hookLogQuerySchema, 'query')
    const service = new HookLogService()
    const result = await service.listSummariesByUser(user.id, query)
    return paginatedResponse(result.items, result.total, query.page, query.limit, '查询成功')
})
