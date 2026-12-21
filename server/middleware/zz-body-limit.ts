import { defineEventHandler } from 'h3'
import { enforceBodyLimit, getBodyLimitForPath } from '@/server/utils/body-limit'

/** 统一 API 请求体大小限制（超限 413），在路由/认证 handler 读取 body 前生效 */
export default defineEventHandler(async (event) => {
    const limit = getBodyLimitForPath(event.path)
    if (limit === null) {
        return
    }
    await enforceBodyLimit(event, limit)
})
