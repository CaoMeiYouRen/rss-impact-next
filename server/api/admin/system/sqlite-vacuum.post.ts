import { defineEventHandler } from 'h3'
import { requireAdmin } from '@/server/utils/session'
import { successResponse } from '@/server/utils/api-response'
import { SystemService } from '@/server/services/system.service'

/** 管理端 SQLite VACUUM（仅 admin；非 SQLite 返回 400） */
export default defineEventHandler(async (event) => {
    const admin = await requireAdmin(event)
    const service = new SystemService()
    const result = await service.vacuumSqlite(admin.id)
    return successResponse(result, '操作成功')
})
