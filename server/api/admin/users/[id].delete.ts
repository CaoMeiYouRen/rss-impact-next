import { defineEventHandler } from 'h3'
import { requireAdmin } from '@/server/utils/session'
import { validateRequest } from '@/server/utils/validate'
import { successResponse } from '@/server/utils/api-response'
import { idParamSchema } from '@/server/schemas/rss'
import { UserAdminService } from '@/server/services/user-admin.service'

/** 管理端删除用户（仅 admin；禁止自删与删除最后一个管理员；业务数据保留） */
export default defineEventHandler(async (event) => {
    const admin = await requireAdmin(event)
    const params = await validateRequest(event, idParamSchema, 'params')
    const service = new UserAdminService()
    const result = await service.delete(params.id, admin.id)
    return successResponse(result, '删除成功')
})
