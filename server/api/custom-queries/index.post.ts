import { defineEventHandler } from 'h3'
import { requireAuth } from '@/server/utils/session'
import { validateRequest } from '@/server/utils/validate'
import { successResponse } from '@/server/utils/api-response'
import { createCustomQuerySchema } from '@/server/schemas/custom-queries'
import { CustomQueryService } from '@/server/services/custom-query.service'

/** 创建自定义查询（生成不可变 key 与派生 url；校验关联分类/订阅归属） */
export default defineEventHandler(async (event) => {
    const user = await requireAuth(event)
    const body = await validateRequest(event, createCustomQuerySchema, 'body')
    const service = new CustomQueryService()
    const created = await service.create(user.id, body)
    return successResponse(created, '创建成功')
})
