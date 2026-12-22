import { defineEventHandler } from 'h3'
import { requireAuth } from '@/server/utils/session'
import { validateRequest } from '@/server/utils/validate'
import { paginatedResponse } from '@/server/utils/api-response'
import { resourceQuerySchema } from '@/server/schemas/resources'
import { ResourceService } from '@/server/services/resource.service'

/** 资源列表（用户隔离；不返回磁盘绝对路径，附 sizeFormat） */
export default defineEventHandler(async (event) => {
    const user = await requireAuth(event)
    const query = await validateRequest(event, resourceQuerySchema, 'query')
    const service = new ResourceService()
    const result = await service.listByUser(user.id, query)
    return paginatedResponse(result.items, result.total, query.page, query.limit, '查询成功')
})
