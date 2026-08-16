import { defineEventHandler } from 'h3'
import { getDataSource } from '@/server/database'
import { ProxyConfig } from '@/server/entities/proxy-config.entity'
import { requireAuth } from '@/server/utils/session'
import { validateRequest } from '@/server/utils/validate'
import { successResponse } from '@/server/utils/api-response'
import { Errors } from '@/server/utils/errors'
import { idParamSchema } from '@/server/schemas/rss'

/**
 * 删除代理配置（用户隔离；引用该代理的订阅源 proxyConfigId 置空）
 *
 * DELETE /api/proxy-configs/:id
 */
export default defineEventHandler(async (event) => {
    const user = await requireAuth(event)
    const params = await validateRequest(event, idParamSchema, 'params')

    const dataSource = await getDataSource()
    const repository = dataSource.getRepository(ProxyConfig)
    const proxyConfig = await repository.findOneBy({ id: params.id, userId: user.id })
    if (!proxyConfig) {
        throw Errors.notFound('代理配置')
    }

    await repository.delete(proxyConfig.id)
    return successResponse({ id: proxyConfig.id }, '删除成功')
})
