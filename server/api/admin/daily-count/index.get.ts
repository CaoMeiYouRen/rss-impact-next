import { defineEventHandler } from 'h3'
import { requireAdmin } from '@/server/utils/session'
import { validateRequest } from '@/server/utils/validate'
import { paginatedResponse } from '@/server/utils/api-response'
import { dailyCountQuerySchema } from '@/server/schemas/admin'
import { DailyCountService } from '@/server/services/daily-count.service'

/** 管理端日统计列表（仅 admin；日期范围/分页，按日期倒序） */
export default defineEventHandler(async (event) => {
    await requireAdmin(event)
    const query = await validateRequest(event, dailyCountQuerySchema, 'query')
    const service = new DailyCountService()
    const result = await service.list(query)
    return paginatedResponse(result.items, result.total, query.page, query.limit, '查询成功')
})
