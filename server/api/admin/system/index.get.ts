import { defineEventHandler } from 'h3'
import { requireAdmin } from '@/server/utils/session'
import { successResponse } from '@/server/utils/api-response'
import { SystemService } from '@/server/services/system.service'

/** 管理端系统信息（仅 admin；脱敏，不返回环境变量/连接串/数据库路径） */
export default defineEventHandler(async (event) => {
    await requireAdmin(event)
    const service = new SystemService()
    const info = await service.getSystemInfo()
    return successResponse(info, '查询成功')
})
