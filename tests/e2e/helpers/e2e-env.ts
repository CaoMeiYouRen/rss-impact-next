import path from 'node:path'
import Database from 'better-sqlite3'
import type { APIRequestContext } from '@playwright/test'

export const E2E_HOST = process.env.E2E_HOST ?? '127.0.0.1'
export const E2E_PORT = Number(process.env.E2E_PORT ?? 3100)
export const E2E_BASE_URL = `http://${E2E_HOST}:${E2E_PORT}`
export const E2E_DB_PATH = 'test/.tmp/e2e.db'
// 仅用于本地/CI Playwright 的临时测试数据库（gitignored），不连接任何生产或共享环境
export const E2E_AUTH_SECRET = 'rss-impact-next-e2e-test-secret-0123456789'
export const E2E_HEALTH_SECRET = 'rss-impact-next-e2e-health-secret'

export function buildE2eServerEnv(): Record<string, string> {
    return {
        NODE_ENV: 'production',
        HOST: E2E_HOST,
        PORT: String(E2E_PORT),
        DATABASE_TYPE: 'sqlite',
        DB_PATH: E2E_DB_PATH,
        DB_MIGRATIONS_RUN: 'true',
        BETTER_AUTH_SECRET: E2E_AUTH_SECRET,
        BETTER_AUTH_URL: E2E_BASE_URL,
        HEALTH_CHECK_SECRET: E2E_HEALTH_SECRET,
        ALLOW_PRIVATE_FEED_URLS: 'true',
        ALLOW_PRIVATE_FEED_URLS_ALLOW_PRODUCTION: 'true',
        // E2E 在同一 127.0.0.1 上注册/登录大量用户；认证限流另有独立集成测试验证默认严格值
        AUTH_RATE_LIMIT_MAX: '1000',
        RATE_LIMIT_AUTH_MAX_REQUESTS: '1000',
        RATE_LIMIT_MAX_REQUESTS: '1000',
        SSRF_ALLOW_PRIVATE_NETWORK: 'true',
        RESOURCE_DOWNLOAD_PATH: 'test/.tmp/e2e-resources',
    }
}

/** 触发 TypeORM 初始化与迁移，确保认证表存在（幂等） */
export async function ensureDatabase(request: APIRequestContext): Promise<void> {
    const response = await request.get(`${E2E_BASE_URL}/api/health/database`, {
        headers: { authorization: `Bearer ${E2E_HEALTH_SECRET}` },
    })
    if (!response.ok()) {
        throw new Error(`E2E 数据库初始化失败: ${response.status()} ${await response.text()}`)
    }
}

export const E2E_PASSWORD = 'S11SmokePass123!'

/** 将指定邮箱提升为管理员（仅用于隔离的 E2E 测试数据库） */
export function promoteToAdmin(email: string, demoteOthers = false): void {
    const sqlite = new Database(path.resolve(process.cwd(), E2E_DB_PATH))
    try {
        if (demoteOthers) {
            sqlite.prepare('UPDATE "user" SET role = ? WHERE role = ? AND email != ?').run('user', 'admin', email)
        }
        sqlite.prepare('UPDATE "user" SET role = ? WHERE email = ?').run('admin', email)
    } finally {
        sqlite.close()
    }
}

export function uniqueEmail(prefix = 'e2e'): string {
    const random = Math.random().toString(36).slice(2, 8)
    return `${prefix}-${Date.now()}-${random}@example.com`
}

export function collectPageErrors(page: import('@playwright/test').Page): string[] {
    const errors: string[] = []
    page.on('pageerror', (error) => {
        errors.push(`pageerror: ${error.message}`)
    })
    page.on('console', (message) => {
        if (message.type() === 'error') {
            errors.push(`console: ${message.text()}`)
        }
    })
    return errors
}
