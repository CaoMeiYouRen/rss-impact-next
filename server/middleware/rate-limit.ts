import { defineEventHandler } from 'h3'
import { endpointKeyGenerator, getRateLimitConfigFromEnv, rateLimit } from '@/server/utils/rate-limit'
import { getNormalizedPathname } from '@/server/utils/request-path'

const envConfig = getRateLimitConfigFromEnv()

function positiveEnvNumber(name: string, fallback: number): number {
    const parsed = Number(process.env[name])
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}

const authLimiter = rateLimit({
    windowMs: envConfig.windowMs ?? 60_000,
    maxRequests: positiveEnvNumber('RATE_LIMIT_AUTH_MAX_REQUESTS', 120),
    keyGenerator: endpointKeyGenerator,
})

const authCriticalLimiter = rateLimit({
    windowMs: 10_000,
    maxRequests: positiveEnvNumber('AUTH_RATE_LIMIT_MAX', 3),
    keyGenerator: endpointKeyGenerator,
})

const CRITICAL_AUTH_ROUTES = [
    /^\/api\/auth\/(sign-in|sign-up|change-password|change-email)(\/|$)/,
]

const expensiveLimiter = rateLimit({
    windowMs: envConfig.windowMs ?? 60_000,
    maxRequests: envConfig.maxRequests ?? 100,
    keyGenerator: endpointKeyGenerator,
})

const EXPENSIVE_ROUTES = [
    /^\/api\/feeds\/preview$/,
    /^\/api\/feeds\/import$/,
    /^\/api\/feeds\/[^/]+\/refresh$/,
    /^\/api\/feeds$/,
]

/** 认证与高成本业务写接口限流（键为可信 IP + 路径，伪造 X-Forwarded-For 不能绕过） */
export default defineEventHandler((event) => {
    if (!event.path.startsWith('/api/')) {
        return
    }
    const method = event.method.toUpperCase()
    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
        return
    }
    const pathname = getNormalizedPathname(event.path)
    if (pathname.startsWith('/api/auth/')) {
        if (CRITICAL_AUTH_ROUTES.some((pattern) => pattern.test(pathname))) {
            authCriticalLimiter(event)
            return
        }
        authLimiter(event)
        return
    }
    if (method === 'POST' && EXPENSIVE_ROUTES.some((pattern) => pattern.test(pathname))) {
        expensiveLimiter(event)
    }
})
