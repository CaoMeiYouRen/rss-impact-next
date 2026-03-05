import { logger } from './logger'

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
}
