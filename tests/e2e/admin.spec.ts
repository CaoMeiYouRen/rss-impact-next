import { expect, test } from '@playwright/test'
import { E2E_BASE_URL, ensureDatabase, uniqueEmail } from './helpers/e2e-env'
import { loginAdmin, loginUser, rowFor } from './helpers/rss-fixture'

test.beforeEach(async ({ request }) => {
    await ensureDatabase(request)
})

function todayString(): string {
    const now = new Date()
    const pad = (value: number): string => String(value).padStart(2, '0')
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

test('非管理员访问管理端被拒，未登录管理 API 返回 401', async ({ page }, testInfo) => {
    const anonymous = await fetch(`${E2E_BASE_URL}/api/admin/users`)
    expect(anonymous.status).toBe(401)

    await loginUser(page)
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    if (testInfo.project.name === 'desktop-1440') {
        const sidebar = page.getByRole('complementary')
        await expect(sidebar.getByText('管理', { exact: true })).toHaveCount(0)
        await expect(sidebar.getByRole('link', { name: '用户管理' })).toHaveCount(0)
    }
    const forbidden = await page.request.get('/api/admin/users')
    expect(forbidden.status()).toBe(403)
    const forbiddenSystem = await page.request.get('/api/admin/system')
    expect(forbiddenSystem.status()).toBe(403)

    for (const path of ['/admin/users', '/admin/system', '/admin/daily-count']) {
        await page.goto(path)
        await expect(page).toHaveURL(/\/$/)
    }
})

test('管理员用户管理：创建、编辑、删除与自删/最后管理员保护', async ({ page }, testInfo) => {
    const adminEmail = await loginAdmin(page)
    await page.goto('/')
    if (testInfo.project.name === 'desktop-1440') {
        const sidebar = page.getByRole('complementary')
        const usersLink = sidebar.getByRole('link', { name: '用户管理' })
        await expect(usersLink).toBeVisible()
        await usersLink.click()
    } else {
        await page.goto('/admin/users')
    }
    await expect(page).toHaveURL(/\/admin\/users$/)
    await expect(page.getByRole('heading', { level: 1, name: '用户管理' })).toBeVisible()

    const managedEmail = uniqueEmail('managed')
    await page.getByRole('button', { name: '新建用户' }).click()
    await page.locator('input[name="email"]').fill(managedEmail)
    await page.locator('input[name="name"]').fill('被管理用户')
    await page.locator('input[name="password"]').fill('password123')
    await page.getByRole('button', { name: '保存' }).click()
    const createdRow = rowFor(page, testInfo.project.name, managedEmail)
    await expect(createdRow).toBeVisible()

    await createdRow.getByRole('button', { name: '编辑' }).click()
    await page.locator('input[name="name"]').fill('被管理用户已更新')
    await page.getByRole('button', { name: '保存' }).click()
    const updatedRow = rowFor(page, testInfo.project.name, '被管理用户已更新')
    await expect(updatedRow).toBeVisible()

    await updatedRow.getByRole('button', { name: '删除' }).click()
    const confirm = page.getByRole('alertdialog')
    await expect(confirm).toBeVisible()
    await confirm.getByRole('button', { name: '删除' }).click()
    await expect(rowFor(page, testInfo.project.name, managedEmail)).toHaveCount(0)

    // 当前登录管理员不可自删；最后一个管理员不可降级
    const selfRow = rowFor(page, testInfo.project.name, adminEmail)
    await expect(selfRow.getByRole('button', { name: '删除' })).toBeDisabled()

    const list = await page.request.get('/api/admin/users', { params: { keyword: adminEmail } })
    const body = await list.json() as { data: { items: { id: string }[] } }
    const selfId = body.data.items[0]!.id
    const demoteSelf = await page.request.put(`/api/admin/users/${selfId}`, {
        headers: { origin: E2E_BASE_URL },
        data: { role: 'user' },
    })
    expect(demoteSelf.status()).toBe(400)
    expect((await demoteSelf.json() as { message: string }).message).toBe('不能移除最后一个管理员')

    const deleteSelf = await page.request.delete(`/api/admin/users/${selfId}`, {
        headers: { origin: E2E_BASE_URL },
    })
    expect(deleteSelf.status()).toBe(400)
    expect((await deleteSelf.json() as { message: string }).message).toBe('不能删除当前登录用户')
})

test('系统信息与维护：脱敏展示、SQLite VACUUM 与空订阅清理', async ({ page }) => {
    await loginAdmin(page)
    const suffix = Date.now()
    const createEnabledFeed = async (title: string, path: string): Promise<string> => {
        const created = await page.request.post('/api/feeds', {
            headers: { origin: E2E_BASE_URL },
            data: { url: `https://example.com/${path}-${suffix}.xml`, title, isEnabled: false },
        })
        expect(created.ok()).toBeTruthy()
        const feed = await created.json() as { data: { id: string } }
        const enabled = await page.request.put(`/api/feeds/${feed.data.id}`, {
            headers: { origin: E2E_BASE_URL },
            data: { isEnabled: true },
        })
        expect(enabled.ok()).toBeTruthy()
        return feed.data.id
    }
    const emptyFeedId = await createEnabledFeed('E2E Empty Feed', 'empty')
    const hookedFeedId = await createEnabledFeed('E2E Hooked Feed', 'hooked')
    const hookRes = await page.request.post('/api/hooks', {
        headers: { origin: E2E_BASE_URL },
        data: {
            name: 'E2E System Hook',
            type: 'webhook',
            config: { url: 'https://example.com/hook', method: 'POST', timeout: 30 },
            filter: {},
            filterout: {},
            feedIds: [hookedFeedId],
        },
    })
    expect(hookRes.ok()).toBeTruthy()

    await page.goto('/admin/system')
    await expect(page.getByRole('heading', { level: 1, name: '系统信息' })).toBeVisible()
    await expect(page.getByText('SQLite').first()).toBeVisible()
    const content = await page.locator('main').innerText()
    expect(content).not.toContain('rss-impact-next-e2e-test-secret')
    expect(content).not.toContain('e2e.db')

    const vacuumResponse = page.waitForResponse((response) => response.url().includes('/api/admin/system/sqlite-vacuum') && response.request().method() === 'POST')
    await page.getByRole('button', { name: '执行 VACUUM' }).click()
    await expect(page.getByRole('alertdialog')).toBeVisible()
    await page.getByRole('alertdialog').getByRole('button', { name: '执行 VACUUM' }).click()
    expect((await vacuumResponse).status()).toBe(200)

    const cleanupResponse = page.waitForResponse((response) => response.url().includes('/api/admin/system/disable-empty-feeds') && response.request().method() === 'POST')
    await page.getByRole('button', { name: '清理空订阅' }).click()
    await expect(page.getByRole('alertdialog')).toBeVisible()
    await page.getByRole('alertdialog').getByRole('button', { name: '清理空订阅' }).click()
    expect((await cleanupResponse).status()).toBe(200)

    const emptyFeed = await page.request.get(`/api/feeds/${emptyFeedId}`)
    expect((await emptyFeed.json() as { data: { isEnabled: boolean } }).data.isEnabled).toBe(false)
    const hookedFeed = await page.request.get(`/api/feeds/${hookedFeedId}`)
    expect((await hookedFeed.json() as { data: { isEnabled: boolean } }).data.isEnabled).toBe(true)
})

test('每日统计：重新统计最近 1 天并展示今日记录', async ({ page }, testInfo) => {
    await loginAdmin(page)
    await page.goto('/admin/daily-count')
    await expect(page.getByRole('heading', { level: 1, name: '每日统计' })).toBeVisible()

    await page.getByRole('spinbutton', { name: '重算天数' }).fill('1')
    const recountResponse = page.waitForResponse((response) => response.url().includes('/api/admin/daily-count/re-count') && response.request().method() === 'POST')
    await page.getByRole('button', { name: '重新统计' }).click()
    await expect(page.getByRole('alertdialog')).toBeVisible()
    await page.getByRole('alertdialog').getByRole('button', { name: '重新统计' }).click()
    expect((await recountResponse).status()).toBe(200)

    const today = todayString()
    await expect(rowFor(page, testInfo.project.name, today)).toBeVisible()
})
