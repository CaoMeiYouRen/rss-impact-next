import { createError, defineEventHandler, getQuery, getRouterParam, setResponseHeader } from 'h3'
import { errorResponse } from '@/server/utils/api-response'
import { AppError } from '@/server/utils/errors'
import { CustomQueryService } from '@/server/services/custom-query.service'

/**
 * 自定义查询公开 RSS/Atom/JSON 输出（key 授权，无登录、无 envelope）
 * 错误响应不回显 key。
 */
export default defineEventHandler(async (event) => {
    const id = getRouterParam(event, 'id') ?? ''
    if (!id || id.length > 255 || !/^[a-zA-Z0-9_-]+$/u.test(id)) {
        throw createError({
            statusCode: 400,
            message: '无效的 Id',
            data: errorResponse(400, '无效的 Id'),
        })
    }
    const rawQuery: unknown = getQuery(event)
    const rawKey = rawQuery && typeof rawQuery === 'object' ? (rawQuery as Record<string, unknown>).key : undefined
    const key: unknown = Array.isArray(rawKey) ? (rawKey as unknown[])[0] : rawKey
    if (!key || typeof key !== 'string') {
        throw new AppError(403, '错误的 key，没有权限访问！', 403)
    }
    const service = new CustomQueryService()
    const result = await service.renderPublicFeed(id, key)
    setResponseHeader(event, 'content-type', result.headers['Content-Type'])
    return result.body
})
