import type { H3Event } from 'h3'
import { getClientIp } from './client-ip'
import { getNormalizedPathname } from './request-path'

interface RateLimitConfig {
    windowMs: number
    maxRequests: number
    keyGenerator?: (event: H3Event) => string
}

interface RateLimitEntry {
    count: number
    resetTime: number
}

const STORE_MAX_ENTRIES = 10_000
const store = new Map<string, RateLimitEntry>()

const defaultConfig: RateLimitConfig = {
    windowMs: 60_000,
    maxRequests: 100,
}

function pruneStore(now: number): void {
    for (const [key, entry] of store.entries()) {
        if (now > entry.resetTime) {
            store.delete(key)
        }
    }
    while (store.size >= STORE_MAX_ENTRIES) {
        const oldestKey = store.keys().next().value
        if (oldestKey === undefined) {
            break
        }
        store.delete(oldestKey)
    }
}

/** 测试辅助：清空限流存储 */
export function resetRateLimitStore(): void {
    store.clear()
}

/** 解析可信客户端 IP（默认忽略不可信 X-Forwarded-For） */
function getClientIP(event: H3Event): string {
    return getClientIp(event)
}

function setHeaderIfPossible(event: H3Event, name: string, value: string | number): void {
    const res = event.node?.res as { setHeader?: (key: string, val: string | number) => void } | undefined
    if (res && typeof res.setHeader === 'function') {
        res.setHeader(name, value)
    }
}

export function rateLimit(config: Partial<RateLimitConfig> = {}) {
    const finalConfig: RateLimitConfig = { ...defaultConfig, ...config }

    return (event: H3Event): void => {
        const key = finalConfig.keyGenerator?.(event) ?? getClientIP(event)
        const now = Date.now()

        if (store.size >= STORE_MAX_ENTRIES) {
            pruneStore(now)
        }
        let entry = store.get(key)
        if (!entry || now > entry.resetTime) {
            entry = { count: 1, resetTime: now + finalConfig.windowMs }
            store.set(key, entry)
        } else {
            entry.count++
        }

        const remaining = Math.max(0, finalConfig.maxRequests - entry.count)
        setHeaderIfPossible(event, 'X-RateLimit-Limit', finalConfig.maxRequests)
        setHeaderIfPossible(event, 'X-RateLimit-Remaining', remaining)
        setHeaderIfPossible(event, 'X-RateLimit-Reset', Math.ceil(entry.resetTime / 1000))

        if (entry.count > finalConfig.maxRequests) {
            const retryAfter = Math.ceil((entry.resetTime - now) / 1000)
            setHeaderIfPossible(event, 'Retry-After', retryAfter)
            const error = new Error('请求过于频繁，请稍后再试') as Error & {
                statusCode: number
                statusMessage: string
                data: { retryAfter: number }
            }
            error.statusCode = 429
            error.statusMessage = 'Too Many Requests'
            error.data = { retryAfter }
            throw error
        }
    }
}

export const rateLimitPresets = {
    strict: { windowMs: 60_000, maxRequests: 10 },
    normal: { windowMs: 60_000, maxRequests: 100 },
    loose: { windowMs: 60_000, maxRequests: 1000 },
} as const

export function getRateLimitConfigFromEnv(): Partial<RateLimitConfig> {
    const config: Partial<RateLimitConfig> = {}
    const windowMs = process.env.RATE_LIMIT_WINDOW_MS
    const maxRequests = process.env.RATE_LIMIT_MAX_REQUESTS
    if (windowMs) {
        const parsed = Number.parseInt(windowMs, 10)
        if (!Number.isNaN(parsed) && parsed > 0) {
            config.windowMs = parsed
        }
    }
    if (maxRequests) {
        const parsed = Number.parseInt(maxRequests, 10)
        if (!Number.isNaN(parsed) && parsed > 0) {
            config.maxRequests = parsed
        }
    }
    return config
}

/** 按 IP + 路由模式限流（不含 query；动态 id 归一，避免按 id 拆分额度） */
export function endpointKeyGenerator(event: H3Event): string {
    const ip = getClientIP(event)
    const rawPathname = getNormalizedPathname(event.path)
    const pathname = /^\/api\/feeds\/[^/]+\/refresh$/.test(rawPathname)
        ? '/api/feeds/:id/refresh'
        : rawPathname
    return `${ip}:${pathname}`
}

export function userKeyGenerator(event: H3Event): string {
    const context = event.context as { user?: { id?: string } } | undefined
    const user = context?.user
    if (user?.id) {
        return `user:${user.id}`
    }
    return getClientIP(event)
}
