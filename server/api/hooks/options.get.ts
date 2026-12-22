import { defineEventHandler } from 'h3'
import { requireAuth } from '@/server/utils/session'
import { successResponse } from '@/server/utils/api-response'
import { HookCrudService } from '@/server/services/hook-crud.service'

/** Hook 表单选项（Hook 类型/推送渠道/方法/AI/BitTorrent 枚举） */
export default defineEventHandler(async (event) => {
    await requireAuth(event)
    const service = new HookCrudService()
    return successResponse(service.options(), '查询成功')
})
