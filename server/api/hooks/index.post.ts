import { defineEventHandler } from 'h3'
import { requireAuth } from '@/server/utils/session'
import { validateRequest } from '@/server/utils/validate'
import { successResponse } from '@/server/utils/api-response'
import { createHookSchema } from '@/server/schemas/hooks'
import { HookCrudService } from '@/server/services/hook-crud.service'

/** 创建 Hook（校验关联订阅/代理归属，响应配置掩码） */
export default defineEventHandler(async (event) => {
    const user = await requireAuth(event)
    const body = await validateRequest(event, createHookSchema, 'body')
    const service = new HookCrudService()
    const hook = await service.create(user.id, body)
    return successResponse(hook, '创建成功')
})
