import { defineEventHandler } from 'h3'
import { requireAuth } from '@/server/utils/session'
import { validateRequest } from '@/server/utils/validate'
import { successResponse } from '@/server/utils/api-response'
import { idParamSchema } from '@/server/schemas/rss'
import { ResourceService } from '@/server/services/resource.service'

/** 删除资源（用户隔离；仅当无其他资源引用同一路径/URL 时清理物理文件） */
export default defineEventHandler(async (event) => {
    const user = await requireAuth(event)
    const params = await validateRequest(event, idParamSchema, 'params')
    const service = new ResourceService()
    const result = await service.deleteForUser(user.id, params.id)
    return successResponse(result, '删除成功')
})
