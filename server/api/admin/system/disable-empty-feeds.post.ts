import { defineEventHandler } from 'h3'
import { requireAdmin } from '@/server/utils/session'
import { successResponse } from '@/server/utils/api-response'
import { SystemService } from '@/server/services/system.service'

/** 管理端空订阅清理（仅 admin；禁用未关联 Hook/自定义查询的已启用订阅，不删除数据） */
export default defineEventHandler(async (event) => {
    const admin = await requireAdmin(event)
    const service = new SystemService()
    const result = await service.disableEmptyFeeds(admin.id)
    return successResponse(result, '操作成功')
})
