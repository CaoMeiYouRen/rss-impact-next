import { existsSync, mkdirSync, rmSync } from 'node:fs'
import Database from 'better-sqlite3'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { $fetch, setup, url } from '@nuxt/test-utils/e2e'

const DB_DIR = 'test/.tmp'
const DB_PATH = `${DB_DIR}/admin-api-e2e.db`

if (existsSync(DB_PATH)) {
    rmSync(DB_PATH)
}
mkdirSync(DB_DIR, { recursive: true })

const AUTH_SECRET = 'rss-impact-next-admin-test-secret-0123456789'

async function signIn(email: string, password: string): Promise<string> {
    const response = await fetch(url('/api/auth/sign-in/email'), {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: url('/') },
        body: JSON.stringify({ email, password }),
    })
    return response.headers.get('set-cookie')?.split(';')[0] ?? ''
}

function todayString(): string {
    const now = new Date()
    const pad = (value: number): string => String(value).padStart(2, '0')
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

describe('管理端 API（admin-only）', async () => {
    await setup({
        server: true,
        setupTimeout: 600000,
        teardownTimeout: 120000,
        env: {
            DATABASE_TYPE: 'sqlite',
            DB_PATH,
            DB_MIGRATIONS_RUN: 'true',
            BETTER_AUTH_SECRET: AUTH_SECRET,
            BETTER_AUTH_URL: 'http://localhost:3000',
            HEALTH_CHECK_SECRET: 'admin-health-check-secret',
            AUTH_RATE_LIMIT_MAX: '1000',
            RATE_LIMIT_AUTH_MAX_REQUESTS: '1000',
            RATE_LIMIT_MAX_REQUESTS: '1000',
        },
    })

    let adminCookie = ''
    let userCookie = ''
    let adminId = ''
    let userId = ''

    beforeAll(async () => {
        await $fetch('/api/health/database', { headers: { authorization: 'Bearer admin-health-check-secret' } })
        for (const [email, name] of [['admin@example.com', '管理员'], ['user@example.com', '普通用户']] as const) {
            await $fetch('/api/auth/sign-up/email', {
                method: 'POST',
                headers: { origin: url('/') },
                body: { name, email, password: 'password123' },
            })
        }
        const sqlite = new Database(DB_PATH)
        try {
            sqlite.prepare('UPDATE "user" SET role = ? WHERE email = ?').run('admin', 'admin@example.com')
            adminId = (sqlite.prepare('SELECT id FROM "user" WHERE email = ?').get('admin@example.com') as { id: string }).id
            userId = (sqlite.prepare('SELECT id FROM "user" WHERE email = ?').get('user@example.com') as { id: string }).id
        } finally {
            sqlite.close()
        }
        adminCookie = await signIn('admin@example.com', 'password123')
        userCookie = await signIn('user@example.com', 'password123')
        expect(adminCookie).toBeTruthy()
        expect(userCookie).toBeTruthy()
    })

    afterAll(() => {
        try {
            if (existsSync(DB_PATH)) {
                rmSync(DB_PATH)
            }
        } catch {
            // ignore
        }
    })

    it('未认证 401、普通用户 403（支持 Accept-Language 本地化）', async () => {
        const anonymous = await $fetch('/api/admin/users').catch((caught: unknown) => caught) as { statusCode?: number, data?: { message?: string } }
        expect(anonymous.statusCode).toBe(401)
        expect(anonymous.data?.message).toBe('未认证，请先登录')

        const forbidden = await $fetch('/api/admin/users', { headers: { cookie: userCookie } }).catch((caught: unknown) => caught) as { statusCode?: number, data?: { message?: string } }
        expect(forbidden.statusCode).toBe(403)
        expect(forbidden.data?.message).toBe('无权限访问此资源')

        const forbiddenEn = await $fetch('/api/admin/system', {
            headers: { cookie: userCookie, 'accept-language': 'en-US' },
        }).catch((caught: unknown) => caught) as { statusCode?: number, data?: { message?: string } }
        expect(forbiddenEn.statusCode).toBe(403)
        expect(forbiddenEn.data?.message).toBe('You do not have permission to access this resource.')

        const forbiddenWrite = await $fetch('/api/admin/system/disable-empty-feeds', {
            method: 'POST',
            headers: { cookie: userCookie, origin: url('/') },
        }).catch((caught: unknown) => caught) as { statusCode?: number }
        expect(forbiddenWrite.statusCode).toBe(403)
    })

    it('用户管理：列表脱敏、创建、登录验证、更新/重置密码吊销会话、删除与保护', async () => {
        const list = await $fetch<{ data: { items: Record<string, unknown>[], total: number } }>('/api/admin/users', {
            headers: { cookie: adminCookie },
        })
        expect(list.data.total).toBeGreaterThanOrEqual(2)
        for (const item of list.data.items) {
            expect(item).not.toHaveProperty('password')
            expect(item).not.toHaveProperty('accounts')
            expect(item).not.toHaveProperty('sessions')
        }

        const created = await $fetch<{ data: { id: string, email: string, role: string } }>('/api/admin/users', {
            method: 'POST',
            headers: { cookie: adminCookie, origin: url('/') },
            body: { email: '  Newbie@Example.com ', name: 'Newbie', role: 'user', password: 'password123' },
        })
        expect(created.data.email).toBe('newbie@example.com')
        expect(created.data.role).toBe('user')
        const newbieId = created.data.id

        const duplicate = await $fetch('/api/admin/users', {
            method: 'POST',
            headers: { cookie: adminCookie, origin: url('/') },
            body: { email: 'newbie@example.com', name: 'Dup', role: 'user', password: 'password123' },
        }).catch((caught: unknown) => caught) as { statusCode?: number, data?: { message?: string } }
        expect(duplicate.statusCode).toBe(409)
        expect(duplicate.data?.message).toBe('邮箱已存在')

        const invalid = await $fetch('/api/admin/users', {
            method: 'POST',
            headers: { cookie: adminCookie, origin: url('/') },
            body: { email: 'bad', name: '', role: 'user', password: '123' },
        }).catch((caught: unknown) => caught) as { statusCode?: number, data?: { data?: { errors?: { message?: string }[] } } }
        expect(invalid.statusCode).toBe(400)
        expect(invalid.data?.data?.errors?.length).toBeGreaterThan(0)

        // 管理端创建的用户可用密码登录（Better-Auth 兼容哈希）
        expect(await signIn('newbie@example.com', 'password123')).toBeTruthy()

        // 重置密码后旧密码不可登录、旧会话失效
        const newbieCookie = await signIn('newbie@example.com', 'password123')
        const reset = await $fetch<{ data: { id: string } }>(`/api/admin/users/${newbieId}`, {
            method: 'PUT',
            headers: { cookie: adminCookie, origin: url('/') },
            body: { name: 'Newbie Renamed', role: 'admin', password: 'newpassword123' },
        })
        expect(reset.data.id).toBe(newbieId)
        const oldSession = await $fetch('/api/feeds', { headers: { cookie: newbieCookie } }).catch((caught: unknown) => caught) as { statusCode?: number }
        expect(oldSession.statusCode).toBe(401)
        const oldPassword = await fetch(url('/api/auth/sign-in/email'), {
            method: 'POST',
            headers: { 'content-type': 'application/json', origin: url('/') },
            body: JSON.stringify({ email: 'newbie@example.com', password: 'password123' }),
        })
        expect(oldPassword.ok).toBe(false)
        expect(await signIn('newbie@example.com', 'newpassword123')).toBeTruthy()

        // 存在两个管理员时可降级另一个；最后一个管理员不可降级/不可自删
        await $fetch(`/api/admin/users/${newbieId}`, {
            method: 'PUT',
            headers: { cookie: adminCookie, origin: url('/') },
            body: { role: 'user' },
        })
        const demoteLast = await $fetch(`/api/admin/users/${adminId}`, {
            method: 'PUT',
            headers: { cookie: adminCookie, origin: url('/') },
            body: { role: 'user' },
        }).catch((caught: unknown) => caught) as { statusCode?: number, data?: { message?: string } }
        expect(demoteLast.statusCode).toBe(400)
        expect(demoteLast.data?.message).toBe('不能移除最后一个管理员')

        const deleteSelf = await $fetch(`/api/admin/users/${adminId}`, {
            method: 'DELETE',
            headers: { cookie: adminCookie, origin: url('/') },
        }).catch((caught: unknown) => caught) as { statusCode?: number, data?: { message?: string } }
        expect(deleteSelf.statusCode).toBe(400)
        expect(deleteSelf.data?.message).toBe('不能删除当前登录用户')

        const deleted = await $fetch<{ data: { id: string } }>(`/api/admin/users/${newbieId}`, {
            method: 'DELETE',
            headers: { cookie: adminCookie, origin: url('/') },
        })
        expect(deleted.data.id).toBe(newbieId)
        const missing = await $fetch(`/api/admin/users/${newbieId}`, {
            headers: { cookie: adminCookie },
        }).catch((caught: unknown) => caught) as { statusCode?: number }
        expect(missing.statusCode).toBe(404)
        expect(userId).toBeTruthy()
    })

    it('系统信息脱敏、SQLite VACUUM 与空订阅清理', async () => {
        const info = await $fetch<{ data: { runtime: { nodeVersion: string }, database: { type: string, tableCount: number } } }>('/api/admin/system', {
            headers: { cookie: adminCookie },
        })
        expect(info.data.runtime.nodeVersion).toBe(process.version)
        expect(info.data.database.type).toBe('sqlite')
        expect(info.data.database.tableCount).toBeGreaterThan(0)
        const serialized = JSON.stringify(info)
        expect(serialized).not.toContain(AUTH_SECRET)
        expect(serialized).not.toContain(DB_PATH)
        expect(serialized).not.toContain('password123')

        const vacuum = await $fetch<{ data: { vacuumed: boolean } }>('/api/admin/system/sqlite-vacuum', {
            method: 'POST',
            headers: { cookie: adminCookie, origin: url('/') },
        })
        expect(vacuum.data.vacuumed).toBe(true)

        const createFeed = async (urlValue: string, title: string): Promise<string> => {
            const created = await $fetch<{ data: { id: string } }>('/api/feeds', {
                method: 'POST',
                headers: { cookie: adminCookie, origin: url('/') },
                body: { url: urlValue, title, isEnabled: false },
            })
            await $fetch(`/api/feeds/${created.data.id}`, {
                method: 'PUT',
                headers: { cookie: adminCookie, origin: url('/') },
                body: { isEnabled: true },
            })
            return created.data.id
        }
        const emptyFeedId = await createFeed('https://example.com/admin-empty.xml', 'Admin Empty')
        const hookedFeedId = await createFeed('https://example.com/admin-hooked.xml', 'Admin Hooked')
        await $fetch('/api/hooks', {
            method: 'POST',
            headers: { cookie: adminCookie, origin: url('/') },
            body: {
                name: 'Admin Hook',
                type: 'webhook',
                config: { url: 'https://example.com/hook', method: 'POST', timeout: 30 },
                filter: {},
                filterout: {},
                feedIds: [hookedFeedId],
            },
        })

        const cleanup = await $fetch<{ data: { disabledFeedIds: string[], disabledCount: number } }>('/api/admin/system/disable-empty-feeds', {
            method: 'POST',
            headers: { cookie: adminCookie, origin: url('/') },
        })
        expect(cleanup.data.disabledFeedIds).toContain(emptyFeedId)
        expect(cleanup.data.disabledFeedIds).not.toContain(hookedFeedId)

        const emptyFeed = await $fetch<{ data: { isEnabled: boolean } }>(`/api/feeds/${emptyFeedId}`, { headers: { cookie: adminCookie } })
        expect(emptyFeed.data.isEnabled).toBe(false)
        const hookedFeed = await $fetch<{ data: { isEnabled: boolean } }>(`/api/feeds/${hookedFeedId}`, { headers: { cookie: adminCookie } })
        expect(hookedFeed.data.isEnabled).toBe(true)
    })

    it('每日统计：重算幂等、查询与参数校验', async () => {
        const recount = await $fetch<{ data: { dayNum: number, created: number, updated: number, unchanged: number, skipped: number } }>('/api/admin/daily-count/re-count', {
            method: 'POST',
            headers: { cookie: adminCookie, origin: url('/') },
            body: { dayNum: 1 },
        })
        expect(recount.data.dayNum).toBe(1)
        expect(recount.data.created + recount.data.updated + recount.data.unchanged).toBe(1)

        const repeat = await $fetch<{ data: { created: number, unchanged: number } }>('/api/admin/daily-count/re-count', {
            method: 'POST',
            headers: { cookie: adminCookie, origin: url('/') },
            body: { dayNum: 1 },
        })
        expect(repeat.data.created).toBe(0)
        expect(repeat.data.unchanged).toBe(1)

        const today = todayString()
        const list = await $fetch<{ data: { items: { date: string, userCount: number, feedCount: number }[], total: number } }>('/api/admin/daily-count', {
            headers: { cookie: adminCookie },
        })
        expect(list.data.total).toBeGreaterThanOrEqual(1)
        expect(list.data.items[0]?.date).toBe(today)
        expect(list.data.items[0]?.userCount).toBeGreaterThanOrEqual(2)
        expect(list.data.items[0]?.feedCount).toBeGreaterThanOrEqual(2)

        const ranged = await $fetch<{ data: { items: { date: string }[] } }>('/api/admin/daily-count', {
            headers: { cookie: adminCookie },
            query: { startDate: today, endDate: today },
        })
        expect(ranged.data.items.every((item) => item.date === today)).toBe(true)

        const invalidRange = await $fetch('/api/admin/daily-count', {
            headers: { cookie: adminCookie, 'accept-language': 'en-US' },
            query: { startDate: '2026-12-25', endDate: '2026-12-24' },
        }).catch((caught: unknown) => caught) as { statusCode?: number, data?: { data?: { errors?: { message?: string }[] } } }
        expect(invalidRange.statusCode).toBe(400)
        expect(invalidRange.data?.data?.errors?.[0]?.message).toBe('Start date must not be after end date')

        const invalidDays = await $fetch('/api/admin/daily-count/re-count', {
            method: 'POST',
            headers: { cookie: adminCookie, origin: url('/') },
            body: { dayNum: 0 },
        }).catch((caught: unknown) => caught) as { statusCode?: number }
        expect(invalidDays.statusCode).toBe(400)
    })
})
