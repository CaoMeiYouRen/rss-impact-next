import { defineEventHandler } from 'h3'
import { requireAuth } from '@/server/utils/session'
import { validateRequest } from '@/server/utils/validate'
import { successResponse } from '@/server/utils/api-response'
import { idParamSchema } from '@/server/schemas/rss'
import { HookCrudService } from '@/server/services/hook-crud.service'

/** 删除 Hook（用户隔离；连接表清理，日志 hookId 置空） */
export default defineEventHandler(async (event) => {
    const user = await requireAuth(event)
    const params = await validateRequest(event, idParamSchema, 'params')
    const service = new HookCrudService()
    const result = await service.delete(user.id, params.id)
    return successResponse(result, '删除成功')
})
