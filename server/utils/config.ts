import { logger } from './logger'
import { hasAnyOidcEnv, resolveOidcConfig } from './oidc'

/**
 * 常见的默认示例密钥，不应在生产环境使用
 */
const DEFAULT_SECRETS = [
    'your-super-secret-key-change-in-production',
    'secret',
    'changeme',
    'development-secret',
]

/**
 * 验证环境变量配置
 *
 * 检查 BETTER_AUTH_SECRET 是否配置正确：
 * 1. 是否存在
 * 2. 长度是否足够（至少 32 字符）
 * 3. 是否使用了默认示例值
 *
 * 生产环境下验证失败会抛出错误，开发环境仅输出警告
 */
export function validateConfig(): void {
    const secret = process.env.BETTER_AUTH_SECRET
    const isProduction = process.env.NODE_ENV === 'production'

    if (!secret) {
        const msg = 'BETTER_AUTH_SECRET 环境变量未设置！'
        if (isProduction) {
            throw new Error(msg)
        }
        logger.warn(msg)
        return
    }

    if (secret.length < 32) {
        const msg = `BETTER_AUTH_SECRET 长度过短 (${secret.length} 字符)，建议至少 32 字符`
        if (isProduction) {
            throw new Error(msg)
        }
        logger.warn(msg)
    }

    if (DEFAULT_SECRETS.includes(secret)) {
        const msg = 'BETTER_AUTH_SECRET 使用了默认示例值，请更换！'
        if (isProduction) {
            throw new Error(msg)
        }
        logger.warn(msg)
    }

    const authUrl = process.env.BETTER_AUTH_URL
    if (authUrl) {
        try {
            const parsed = new URL(authUrl)
            if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
                throw new Error('协议必须为 http/https')
            }
            const isLocalHost = ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname)
            if (isProduction && parsed.protocol === 'http:' && !isLocalHost) {
                throw new Error('生产环境 BETTER_AUTH_URL 必须使用 https')
            }
        } catch {
            const msg = 'BETTER_AUTH_URL 不是合法的 http/https URL！'
            if (isProduction) {
                throw new Error(msg)
            }
            logger.warn(msg)
        }
    } else if (isProduction) {
        throw new Error('BETTER_AUTH_URL 环境变量未设置！')
    }

    if (isProduction && process.env.ALLOW_PRIVATE_FEED_URLS === 'true' && process.env.ALLOW_PRIVATE_FEED_URLS_ALLOW_PRODUCTION !== 'true') {
        logger.warn('检测到生产环境设置 ALLOW_PRIVATE_FEED_URLS=true 但未设置 ALLOW_PRIVATE_FEED_URLS_ALLOW_PRODUCTION=true；SSRF 私网放行将保持关闭')
    }
    if (isProduction && !process.env.HEALTH_CHECK_SECRET) {
        logger.warn('HEALTH_CHECK_SECRET 未设置，/api/health/database 将在生产返回 503')
    }
    if (hasAnyOidcEnv() && !resolveOidcConfig()) {
        logger.warn('OIDC 配置不完整或 discovery 地址无效，第三方登录保持关闭')
    }
}
