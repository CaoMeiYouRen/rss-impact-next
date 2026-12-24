import { defineEventHandler } from 'h3'
import { requireAdmin } from '@/server/utils/session'
import { validateRequest } from '@/server/utils/validate'
import { paginatedResponse } from '@/server/utils/api-response'
import { adminUserQuerySchema } from '@/server/schemas/admin'
import { UserAdminService } from '@/server/services/user-admin.service'

/** 管理端用户列表（仅 admin；分页/搜索/角色过滤，响应脱敏） */
export default defineEventHandler(async (event) => {
    await requireAdmin(event)
    const query = await validateRequest(event, adminUserQuerySchema, 'query')
    const service = new UserAdminService()
    const result = await service.list(query)
    return paginatedResponse(result.items, result.total, query.page, query.limit, '查询成功')
})
