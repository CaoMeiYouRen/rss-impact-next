import { type H3Event, getHeader, createError, setResponseHeader } from 'h3'
import { logger } from './logger'

/**
 * 速率限制配置
 */
interface RateLimitConfig {
    /**
     * 时间窗口（毫秒）
     */
    windowMs: number

    /**
     * 时间窗口内最大请求数
     */
    maxRequests: number

    /**
     * 自定义键生成器，默认使用客户端 IP
     */
    keyGenerator?: (event: H3Event) => string
}

/**
 * 速率限制存储条目
 */
interface RateLimitEntry {
    /**
     * 当前窗口内的请求计数
     */
    count: number

    /**
     * 窗口重置时间戳（毫秒）
     */
    resetTime: number
}

/**
 * 内存存储
 * 适用于单实例部署场景
 */
const store = new Map<string, RateLimitEntry>()

/**
 * 默认配置
 */
const defaultConfig: RateLimitConfig = {
    windowMs: 60_000, // 1 分钟
    maxRequests: 100, // 100 次请求
}

/**
 * 定期清理过期条目的定时器间隔（毫秒）
 */
const CLEANUP_INTERVAL = 60_000 // 每分钟清理一次

/**
 * 清理过期的存储条目
 */
function cleanupExpiredEntries(): void {
    const now = Date.now()
    let cleanedCount = 0

    for (const [key, entry] of store.entries()) {
        if (now > entry.resetTime) {
            store.delete(key)
            cleanedCount++
        }
    }

    if (cleanedCount > 0) {
        logger.debug(`Rate limit cleanup: removed ${cleanedCount} expired entries`)
    }
}

// 启动定期清理定时器
if (import.meta.server) {
    setInterval(cleanupExpiredEntries, CLEANUP_INTERVAL)
}

/**
 * 获取客户端 IP 地址
 *
 * 优先检查代理头，适用于反向代理场景
 *
 * @param event - H3 事件对象
 * @returns 客户端 IP 地址
 */
function getClientIP(event: H3Event): string {
    return getHeader(event, 'x-forwarded-for')?.split(',')[0]?.trim()
        ?? getHeader(event, 'x-real-ip')
        ?? 'unknown'
}

/**
 * 速率限制中间件
 *
 * 基于客户端 IP 实现请求限流，支持自定义配置
 *
 * @param config - 部分速率限制配置，会与默认配置合并
 * @returns 速率限制中间件函数
 *
 * @example
 * ```typescript
 * // 使用预设配置
 * await rateLimit(rateLimitPresets.strict)(event)
 *
 * // 使用自定义配置
 * await rateLimit({ windowMs: 30_000, maxRequests: 5 })(event)
 * ```
 */
export function rateLimit(config: Partial<RateLimitConfig> = {}) {
    const finalConfig: RateLimitConfig = { ...defaultConfig, ...config }

    return (event: H3Event): void => {
        const key = finalConfig.keyGenerator?.(event) ?? getClientIP(event)
        const now = Date.now()

        let entry = store.get(key)

        // 如果条目不存在或已过期，创建新条目
        if (!entry || now > entry.resetTime) {
            entry = { count: 1, resetTime: now + finalConfig.windowMs }
            store.set(key, entry)
        } else {
            entry.count++
        }

        // 计算剩余请求数
        const remaining = Math.max(0, finalConfig.maxRequests - entry.count)

        // 设置速率限制响应头
        setResponseHeader(event, 'X-RateLimit-Limit', finalConfig.maxRequests)
        setResponseHeader(event, 'X-RateLimit-Remaining', remaining)
        setResponseHeader(event, 'X-RateLimit-Reset', Math.ceil(entry.resetTime / 1000))

        // 检查是否超出限制
        if (entry.count > finalConfig.maxRequests) {
            const retryAfter = Math.ceil((entry.resetTime - now) / 1000)
            setResponseHeader(event, 'Retry-After', retryAfter)

            logger.warn(`Rate limit exceeded for ${key}`, {
                count: entry.count,
                limit: finalConfig.maxRequests,
                retryAfter,
            })

            throw createError({
                statusCode: 429,
                message: 'Too Many Requests',
                data: { retryAfter },
            })
        }
    }
}

/**
 * 预定义的速率限制配置
 */
export const rateLimitPresets = {
    /**
     * 严格限制：适用于敏感端点（登录、注册等）
     * 1 分钟内最多 10 次请求
     */
    strict: { windowMs: 60_000, maxRequests: 10 },

    /**
     * 普通限制：适用于一般 API 端点
     * 1 分钟内最多 100 次请求
     */
    normal: { windowMs: 60_000, maxRequests: 100 },

    /**
     * 宽松限制：适用于健康检查等高频端点
     * 1 分钟内最多 1000 次请求
     */
    loose: { windowMs: 60_000, maxRequests: 1000 },
} as const

/**
 * 从环境变量读取速率限制配置
 *
 * @returns 速率限制配置对象
 */
export function getRateLimitConfigFromEnv(): Partial<RateLimitConfig> {
    const config: Partial<RateLimitConfig> = {}

    const windowMs = process.env.RATE_LIMIT_WINDOW_MS
    const maxRequests = process.env.RATE_LIMIT_MAX_REQUESTS

    if (windowMs) {
        const parsed = parseInt(windowMs, 10)
        if (!Number.isNaN(parsed) && parsed > 0) {
            config.windowMs = parsed
        }
    }

    if (maxRequests) {
        const parsed = parseInt(maxRequests, 10)
        if (!Number.isNaN(parsed) && parsed > 0) {
            config.maxRequests = parsed
        }
    }

    return config
}

/**
 * 基于端点路径的键生成器
 *
 * 可用于对特定端点单独限流
 *
 * @param event - H3 事件对象
 * @returns 包含 IP 和路径的复合键
 */
export function endpointKeyGenerator(event: H3Event): string {
    const ip = getClientIP(event)
    const path = event.path || 'unknown'
    return `${ip}:${path}`
}

/**
 * 基于用户 ID 的键生成器
 *
 * 可用于对已认证用户单独限流
 * 注意：如果用户未认证，会回退到 IP 限流
 *
 * @param event - H3 事件对象
 * @returns 用户 ID 或 IP 地址
 */
export function userKeyGenerator(event: H3Event): string {
    // 尝试从上下文获取用户信息
    // 这里假设用户信息存储在 event.context.user 中
    const context = event.context as { user?: { id?: string } } | undefined
    const user = context?.user
    if (user?.id) {
        return `user:${user.id}`
    }
    return getClientIP(event)
}
