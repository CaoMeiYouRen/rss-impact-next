import { createError, defineEventHandler, getHeader } from 'h3'
import { getNormalizedPathname } from '@/server/utils/request-path'

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

/**
 * 业务 API 写请求 Origin / Fetch-Metadata 校验（Better-Auth 自身路由由其内置 CSRF 校验处理）。
 * 无 Origin 的非浏览器客户端请求放行；浏览器跨站 Origin 明确拒绝。
 */
export default defineEventHandler((event) => {
    const pathname = getNormalizedPathname(event.path)
    if (!pathname.startsWith('/api/') || pathname.startsWith('/api/auth/')) {
        return
    }
    if (SAFE_METHODS.has(event.method.toUpperCase())) {
        return
    }

    const origin = getHeader(event, 'origin')
    if (!origin) {
        const fetchSite = getHeader(event, 'sec-fetch-site')
        if (fetchSite && !['same-origin', 'same-site', 'none'].includes(fetchSite)) {
            throw createError({ statusCode: 403, statusMessage: 'Forbidden', message: '跨站请求被拒绝' })
        }
        return
    }

    let originOrigin: string
    try {
        originOrigin = new URL(origin).origin
    } catch {
        throw createError({ statusCode: 403, statusMessage: 'Forbidden', message: '无效的请求来源' })
    }

    const host = getHeader(event, 'host')
    const secure = Boolean((event.node.req.socket as { encrypted?: boolean }).encrypted)
    const allowedOrigins = new Set<string>()
    if (host) {
        allowedOrigins.add(`${secure ? 'https' : 'http'}://${host}`)
    }
    const configuredBaseUrl = process.env.BETTER_AUTH_URL
    if (configuredBaseUrl) {
        try {
            allowedOrigins.add(new URL(configuredBaseUrl).origin)
        } catch {
            // 非法 BETTER_AUTH_URL 由 validateConfig 报告
        }
    }
    if (!allowedOrigins.has(originOrigin)) {
        throw createError({ statusCode: 403, statusMessage: 'Forbidden', message: '跨站请求被拒绝' })
    }
})
