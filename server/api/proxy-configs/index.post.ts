import { defineEventHandler } from 'h3'
import { getDataSource } from '@/server/database'
import { ProxyConfig } from '@/server/entities/proxy-config.entity'
import { requireAuth } from '@/server/utils/session'
import { validateRequest } from '@/server/utils/validate'
import { successResponse } from '@/server/utils/api-response'
import { Errors } from '@/server/utils/errors'
import { createProxyConfigSchema } from '@/server/schemas/rss'
import { assertFetchableProxyUrl } from '@/lib/rss/url-guard'
import { maskUrlCredentials } from '@/server/utils/url-mask'

/**
 * 创建代理配置（用户隔离；同用户下名称唯一）
 *
 * POST /api/proxy-configs
 * 支持 http/https/socks/socks5 协议（schema 白名单校验）
 */
export default defineEventHandler(async (event) => {
    const user = await requireAuth(event)
    const body = await validateRequest(event, createProxyConfigSchema, 'body')

    try {
        await assertFetchableProxyUrl(body.url)
    } catch (error: unknown) {
        throw Errors.badRequest(error instanceof Error ? error.message : '代理地址不安全或不可用')
    }

    const dataSource = await getDataSource()
    const repository = dataSource.getRepository(ProxyConfig)

    const existing = await repository.findOneBy({ userId: user.id, name: body.name })
    if (existing) {
        throw Errors.conflict('同名代理配置')
    }

    const proxyConfig = await repository.save(repository.create({
        ...body,
        userId: user.id,
    }))
    return successResponse({
        ...proxyConfig,
        url: maskUrlCredentials(proxyConfig.url),
    }, '创建成功')
})
