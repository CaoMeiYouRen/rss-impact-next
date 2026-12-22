import { defineEventHandler } from 'h3'
import { requireAuth } from '@/server/utils/session'
import { validateRequest } from '@/server/utils/validate'
import { successResponse } from '@/server/utils/api-response'
import { idParamSchema } from '@/server/schemas/rss'
import { updateHookSchema } from '@/server/schemas/hooks'
import { HookCrudService } from '@/server/services/hook-crud.service'

/** 更新 Hook（掩码/空值/缺省保留已存密钥；关联归属校验；响应掩码） */
export default defineEventHandler(async (event) => {
    const user = await requireAuth(event)
    const params = await validateRequest(event, idParamSchema, 'params')
    const body = await validateRequest(event, updateHookSchema, 'body')
    const service = new HookCrudService()
    const hook = await service.update(user.id, params.id, body)
    return successResponse(hook, '更新成功')
})
