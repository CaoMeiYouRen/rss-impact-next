import { defineEventHandler } from 'h3'
import { requireAuth } from '@/server/utils/session'
import { validateRequest } from '@/server/utils/validate'
import { successResponse } from '@/server/utils/api-response'
import { Errors } from '@/server/utils/errors'
import { idParamSchema } from '@/server/schemas/rss'
import { HookCrudService, serializeHookDetail } from '@/server/services/hook-crud.service'

/** Hook 详情（用户隔离，config 敏感字段掩码） */
export default defineEventHandler(async (event) => {
    const user = await requireAuth(event)
    const params = await validateRequest(event, idParamSchema, 'params')
    const service = new HookCrudService()
    const hook = await service.getForUser(user.id, params.id)
    if (!hook) {
        throw Errors.notFound('Hook')
    }
    return successResponse(serializeHookDetail(hook), '查询成功')
})
