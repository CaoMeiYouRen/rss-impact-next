import { defineEventHandler } from 'h3'
import { requireAuth } from '@/server/utils/session'
import { validateRequest } from '@/server/utils/validate'
import { successResponse } from '@/server/utils/api-response'
import { idParamSchema } from '@/server/schemas/rss'
import { updateCustomQuerySchema } from '@/server/schemas/custom-queries'
import { CustomQueryService } from '@/server/services/custom-query.service'

/** 更新自定义查询（key 不可变；校验 scope/关系归属；缓存失效） */
export default defineEventHandler(async (event) => {
    const user = await requireAuth(event)
    const params = await validateRequest(event, idParamSchema, 'params')
    const body = await validateRequest(event, updateCustomQuerySchema, 'body')
    const service = new CustomQueryService()
    const updated = await service.update(user.id, params.id, body)
    return successResponse(updated, '更新成功')
})
