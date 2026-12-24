import { defineEventHandler, sendRedirect } from 'h3'
import { resolveLegacyRedirect } from '@/server/utils/legacy-routes'

/**
 * 旧版 UI 路由 301 重定向（仅 GET/HEAD 页面路径；保留 locale 前缀与查询串；不拦截 API/静态资源）。
 */
export default defineEventHandler((event) => {
    const method = event.method.toUpperCase()
    if (method !== 'GET' && method !== 'HEAD') {
        return
    }
    const path = event.path
    const pathname = path.split('?')[0] ?? '/'
    if (pathname.startsWith('/api/') || pathname.startsWith('/_nuxt') || pathname.startsWith('/_') || pathname.startsWith('/__')) {
        return
    }
    const target = resolveLegacyRedirect(path)
    if (target) {
        return sendRedirect(event, target, 301)
    }
})
