import { defineEventHandler } from 'h3'
import { requireAuth } from '@/server/utils/session'
import { validateRequest } from '@/server/utils/validate'
import { successResponse } from '@/server/utils/api-response'
import { Errors } from '@/server/utils/errors'
import { idParamSchema } from '@/server/schemas/rss'
import { ResourceService } from '@/server/services/resource.service'

/** 资源详情（用户隔离；不返回磁盘绝对路径） */
export default defineEventHandler(async (event) => {
    const user = await requireAuth(event)
    const params = await validateRequest(event, idParamSchema, 'params')
    const service = new ResourceService()
    const resource = await service.getForUser(user.id, params.id)
    if (!resource) {
        throw Errors.notFound('资源')
    }
    return successResponse(resource, '查询成功')
})
