import { defineEventHandler } from 'h3'
import { requireAdmin } from '@/server/utils/session'
import { validateRequest } from '@/server/utils/validate'
import { successResponse } from '@/server/utils/api-response'
import { idParamSchema } from '@/server/schemas/rss'
import { UserAdminService } from '@/server/services/user-admin.service'

/** 管理端用户详情（仅 admin；响应脱敏） */
export default defineEventHandler(async (event) => {
    await requireAdmin(event)
    const params = await validateRequest(event, idParamSchema, 'params')
    const service = new UserAdminService()
    const user = await service.getDetail(params.id)
    return successResponse(user, '查询成功')
})
