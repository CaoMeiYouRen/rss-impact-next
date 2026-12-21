import { defineEventHandler } from 'h3'
import { getDataSource } from '@/server/database'
import { Feed } from '@/server/entities/feed.entity'
import { requireAuth } from '@/server/utils/session'
import { validateRequest } from '@/server/utils/validate'
import { successResponse } from '@/server/utils/api-response'
import { Errors } from '@/server/utils/errors'
import { idParamSchema } from '@/server/schemas/rss'
import { maskUrlCredentials } from '@/server/utils/url-mask'

/**
 * 订阅源详情（用户隔离）
 *
 * GET /api/feeds/:id
 * 安全说明：relations 加载的 category/proxyConfig 未附加归属条件——跨用户引用在创建/更新
 * 时已被校验拦截（见 index.post / [id].put 归属校验），当前仅理论上的存量脏数据可达；
 * 项目尚无生产数据，接受该纵深缺失（已审计登记）。
 */
export default defineEventHandler(async (event) => {
    const user = await requireAuth(event)
    const params = await validateRequest(event, idParamSchema, 'params')

    const dataSource = await getDataSource()
    const repository = dataSource.getRepository(Feed)
    const feed = await repository.findOne({
        where: { id: params.id, userId: user.id },
        relations: { category: true, proxyConfig: true },
    })
    if (!feed) {
        throw Errors.notFound('订阅源')
    }
    return successResponse({
        ...feed,
        proxyConfig: feed.proxyConfig
            ? { ...feed.proxyConfig, url: maskUrlCredentials(feed.proxyConfig.url) }
            : null,
    }, '查询成功')
})
