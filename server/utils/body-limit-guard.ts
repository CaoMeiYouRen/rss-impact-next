import type { H3Event } from 'h3'
import { enforceBodyLimit, getBodyLimitForPath } from './body-limit'
import { getNormalizedPathname } from './request-path'
import { getServerSession } from './session'

/**
 * 统一 API 请求体大小限制（超限 413），在路由/认证 handler 读取 body 前生效。
 * /api/feeds/import 为 16MiB 大请求体入口：未认证请求先做会话预检，不读取/缓冲请求体。
 */
export async function enforceApiBodyLimit(event: H3Event): Promise<void> {
    const limit = getBodyLimitForPath(event.path)
    if (limit === null) {
        return
    }
    if (getNormalizedPathname(event.path) === '/api/feeds/import') {
        const session = await getServerSession(event)
        if (!session?.user) {
            return
        }
    }
    await enforceBodyLimit(event, limit)
}
