import { defineEventHandler } from 'h3'
import { requireAuth } from '@/server/utils/session'
import { validateRequest } from '@/server/utils/validate'
import { successResponse } from '@/server/utils/api-response'
import { Errors } from '@/server/utils/errors'
import { idParamSchema } from '@/server/schemas/rss'
import { HookLogService } from '@/server/services/hook-log.service'

/** Hook 日志详情（只读，用户隔离；data/headers 为已脱敏截断值） */
export default defineEventHandler(async (event) => {
    const user = await requireAuth(event)
    const params = await validateRequest(event, idParamSchema, 'params')
    const service = new HookLogService()
    const log = await service.getDetailForUser(user.id, params.id)
    if (!log) {
        throw Errors.notFound('Hook 日志')
    }
    return successResponse(log, '查询成功')
})
