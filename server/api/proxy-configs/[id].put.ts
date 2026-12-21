import { defineEventHandler } from 'h3'
import { getDataSource } from '@/server/database'
import { ProxyConfig } from '@/server/entities/proxy-config.entity'
import { requireAuth } from '@/server/utils/session'
import { validateRequest } from '@/server/utils/validate'
import { successResponse } from '@/server/utils/api-response'
import { Errors } from '@/server/utils/errors'
import { idParamSchema, updateProxyConfigSchema } from '@/server/schemas/rss'
import { assertFetchableProxyUrl } from '@/lib/rss/url-guard'
import { maskUrlCredentials } from '@/server/utils/url-mask'

/**
 * 更新代理配置（用户隔离；名称唯一性排除自身）
 *
 * PUT /api/proxy-configs/:id
 */
export default defineEventHandler(async (event) => {
    const user = await requireAuth(event)
    const params = await validateRequest(event, idParamSchema, 'params')
    const body = await validateRequest(event, updateProxyConfigSchema, 'body')

    if (body.url) {
        try {
            await assertFetchableProxyUrl(body.url)
        } catch (error: unknown) {
            throw Errors.badRequest(error instanceof Error ? error.message : '代理地址不安全或不可用')
        }
    }

    const dataSource = await getDataSource()
    const repository = dataSource.getRepository(ProxyConfig)

    const proxyConfig = await repository.findOneBy({ id: params.id, userId: user.id })
    if (!proxyConfig) {
        throw Errors.notFound('代理配置')
    }

    if (body.name && body.name !== proxyConfig.name) {
        const existing = await repository.findOneBy({ userId: user.id, name: body.name })
        if (existing && existing.id !== params.id) {
            throw Errors.conflict('同名代理配置')
        }
    }

    Object.assign(proxyConfig, body)
    const updated = await repository.save(proxyConfig)
    return successResponse({
        ...updated,
        url: maskUrlCredentials(updated.url),
    }, '更新成功')
})
