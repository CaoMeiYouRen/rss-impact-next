import { defineEventHandler } from 'h3'
import { getDataSource } from '@/server/database'
import { User } from '@/server/entities/user.entity'
import { requireAuth } from '@/server/utils/session'
import { validateRequest } from '@/server/utils/validate'
import { successResponse } from '@/server/utils/api-response'
import { updateProfileSchema } from '@/server/schemas/profile'

/** 更新当前登录用户个人资料（仅显示名称；不接受角色/邮箱/密码等字段） */
export default defineEventHandler(async (event) => {
    const user = await requireAuth(event)
    const body = await validateRequest(event, updateProfileSchema, 'body')
    const dataSource = await getDataSource()
    const name = body.name.trim()
    await dataSource.getRepository(User).update({ id: user.id }, { name })
    return successResponse({ id: user.id, name }, '更新成功')
})
