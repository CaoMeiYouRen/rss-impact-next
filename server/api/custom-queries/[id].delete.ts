import { defineEventHandler } from 'h3'
import { requireAuth } from '@/server/utils/session'
import { validateRequest } from '@/server/utils/validate'
import { successResponse } from '@/server/utils/api-response'
import { idParamSchema } from '@/server/schemas/rss'
import { CustomQueryService } from '@/server/services/custom-query.service'

/** 删除自定义查询（用户隔离；关系清理并失效缓存） */
export default defineEventHandler(async (event) => {
    const user = await requireAuth(event)
    const params = await validateRequest(event, idParamSchema, 'params')
    const service = new CustomQueryService()
    const result = await service.delete(user.id, params.id)
    return successResponse(result, '删除成功')
})
