import { defineEventHandler } from 'h3'
import { getDataSource } from '@/server/database'
import { Feed } from '@/server/entities/feed.entity'
import { Category } from '@/server/entities/category.entity'
import { ProxyConfig } from '@/server/entities/proxy-config.entity'
import { requireAuth } from '@/server/utils/session'
import { validateRequest } from '@/server/utils/validate'
import { successResponse } from '@/server/utils/api-response'
import { Errors } from '@/server/utils/errors'
import { idParamSchema, updateFeedSchema } from '@/server/schemas/rss'

/**
 * 更新订阅源（用户隔离；URL 唯一性排除自身）
 *
 * PUT /api/feeds/:id
 * 对齐旧版：URL 变更需避免与既有订阅冲突；isEnabled 变更由调度器（每 5 分钟轮询）接管，
 * 无需动态启停定时任务。
 * 安全：categoryId/proxyConfigId 变更时必须归属当前用户（防跨用户引用泄露代理凭据）
 */
export default defineEventHandler(async (event) => {
    const user = await requireAuth(event)
    const params = await validateRequest(event, idParamSchema, 'params')
    const body = await validateRequest(event, updateFeedSchema, 'body')

    const dataSource = await getDataSource()
    const repository = dataSource.getRepository(Feed)

    const feed = await repository.findOneBy({ id: params.id, userId: user.id })
    if (!feed) {
        throw Errors.notFound('订阅源')
    }

    if (body.url && body.url !== feed.url) {
        const existing = await repository.findOneBy({ userId: user.id, url: body.url })
        if (existing && existing.id !== params.id) {
            throw Errors.conflict('相同 URL 的订阅源')
        }
    }

    // 引用归属校验：分类与代理配置必须属于当前用户
    if (body.categoryId && body.categoryId !== feed.categoryId) {
        const category = await dataSource.getRepository(Category).findOneBy({ id: body.categoryId, userId: user.id })
        if (!category) {
            throw Errors.badRequest('分类不存在')
        }
    }
    if (body.proxyConfigId && body.proxyConfigId !== feed.proxyConfigId) {
        const proxyConfig = await dataSource.getRepository(ProxyConfig).findOneBy({ id: body.proxyConfigId, userId: user.id })
        if (!proxyConfig) {
            throw Errors.badRequest('代理配置不存在')
        }
    }

    Object.assign(feed, body)
    const updated = await repository.save(feed)
    return successResponse(updated, '更新成功')
})
