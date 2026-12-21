import { defineEventHandler } from 'h3'
import { getDataSource } from '@/server/database'
import { ProxyConfig } from '@/server/entities/proxy-config.entity'
import { requireAuth } from '@/server/utils/session'
import { successResponse } from '@/server/utils/api-response'
import { maskUrlCredentials } from '@/server/utils/url-mask'

/**
 * 代理配置列表（用户隔离，全量返回）
 *
 * GET /api/proxy-configs
 */
export default defineEventHandler(async (event) => {
    const user = await requireAuth(event)
    const dataSource = await getDataSource()
    const repository = dataSource.getRepository(ProxyConfig)
    const proxyConfigs = await repository.find({
        where: { userId: user.id },
        order: { createdAt: 'DESC' },
    })
    return successResponse(proxyConfigs.map((item) => ({
        ...item,
        url: maskUrlCredentials(item.url),
    })), '查询成功')
})
