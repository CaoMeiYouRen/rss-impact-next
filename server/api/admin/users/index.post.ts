import { defineEventHandler } from 'h3'
import { requireAdmin } from '@/server/utils/session'
import { validateRequest } from '@/server/utils/validate'
import { successResponse } from '@/server/utils/api-response'
import { createAdminUserSchema } from '@/server/schemas/admin'
import { UserAdminService } from '@/server/services/user-admin.service'

/** 管理端创建用户（仅 admin；使用 Better-Auth 兼容密码哈希，响应脱敏） */
export default defineEventHandler(async (event) => {
    const admin = await requireAdmin(event)
    const body = await validateRequest(event, createAdminUserSchema, 'body')
    const service = new UserAdminService()
    const user = await service.create(body, admin.id)
    return successResponse(user, '创建成功')
})
