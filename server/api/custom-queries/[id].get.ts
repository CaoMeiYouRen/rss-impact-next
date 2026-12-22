import { defineEventHandler } from 'h3'
import { requireAuth } from '@/server/utils/session'
import { validateRequest } from '@/server/utils/validate'
import { successResponse } from '@/server/utils/api-response'
import { Errors } from '@/server/utils/errors'
import { idParamSchema } from '@/server/schemas/rss'
import { CustomQueryService } from '@/server/services/custom-query.service'

/** 自定义查询详情（用户隔离；key 仅本人可见） */
export default defineEventHandler(async (event) => {
    const user = await requireAuth(event)
    const params = await validateRequest(event, idParamSchema, 'params')
    const service = new CustomQueryService()
    const detail = await service.getForUser(user.id, params.id)
    if (!detail) {
        throw Errors.notFound('自定义查询')
    }
    return successResponse(detail, '查询成功')
})
