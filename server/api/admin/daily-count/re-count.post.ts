import { defineEventHandler } from 'h3'
import { requireAdmin } from '@/server/utils/session'
import { validateRequest } from '@/server/utils/validate'
import { successResponse } from '@/server/utils/api-response'
import { recountDailyCountSchema } from '@/server/schemas/admin'
import { DailyCountService } from '@/server/services/daily-count.service'

/** 管理端重算日统计（仅 admin；最近 N 天含今天，幂等） */
export default defineEventHandler(async (event) => {
    await requireAdmin(event)
    const body = await validateRequest(event, recountDailyCountSchema, 'body')
    const service = new DailyCountService()
    const result = await service.recount(body.dayNum)
    return successResponse(result, '重新统计成功')
})
