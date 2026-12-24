import { defineEventHandler } from 'h3'
import { getServerSession, requireAdmin } from '@/server/utils/session'
import { validateRequest } from '@/server/utils/validate'
import { successResponse } from '@/server/utils/api-response'
import { idParamSchema } from '@/server/schemas/rss'
import { updateAdminUserSchema } from '@/server/schemas/admin'
import { UserAdminService } from '@/server/services/user-admin.service'

/** 管理端更新用户（仅 admin；名称/角色/重置密码；重置密码吊销目标用户其他会话） */
export default defineEventHandler(async (event) => {
    const admin = await requireAdmin(event)
    const session = await getServerSession(event)
    const params = await validateRequest(event, idParamSchema, 'params')
    const body = await validateRequest(event, updateAdminUserSchema, 'body')
    const service = new UserAdminService()
    const user = await service.update(params.id, body, {
        actorId: admin.id,
        keepSessionId: session?.session.id,
    })
    return successResponse(user, '更新成功')
})
