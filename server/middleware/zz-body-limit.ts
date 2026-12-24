import { defineEventHandler } from 'h3'
import { enforceApiBodyLimit } from '@/server/utils/body-limit-guard'

/** 统一 API 请求体大小限制（超限 413），在路由/认证 handler 读取 body 前生效 */
export default defineEventHandler(async (event) => {
    await enforceApiBodyLimit(event)
})
