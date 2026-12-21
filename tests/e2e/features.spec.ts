import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { expect, test } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { E2E_BASE_URL, E2E_PASSWORD, ensureDatabase } from './helpers/e2e-env'
import { loginUser, rssBaseUrl, rowFor, startRssFixture, stopRssFixture } from './helpers/rss-fixture'

test.beforeAll(startRssFixture)
test.afterAll(stopRssFixture)
test.beforeEach(async ({ request }) => {
    await ensureDatabase(request)
})

test('categories 与 proxy-configs CRUD 全链路', async ({ page }, testInfo) => {
    await loginUser(page)
    await page.goto('/categories')
    await expect(page.getByRole('heading', { level: 1, name: '分类管理' })).toBeVisible()
    await page.getByRole('button', { name: '新建分类' }).click()
    await page.locator('input[name="name"]').fill('Tech')
    await page.getByRole('button', { name: '保存' }).click()
    const categoryRow = rowFor(page, testInfo.project.name, 'Tech')
    await expect(categoryRow).toBeVisible()
    await categoryRow.getByRole('button', { name: '编辑' }).click()
    await page.locator('input[name="name"]').fill('Tech 2')
    await page.getByRole('button', { name: '保存' }).click()
    await expect(rowFor(page, testInfo.project.name, 'Tech 2')).toBeVisible()
    await rowFor(page, testInfo.project.name, 'Tech 2').getByRole('button', { name: '删除' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: '删除' }).click()
    await expect(rowFor(page, testInfo.project.name, 'Tech 2')).toHaveCount(0)

    await page.goto('/proxy-configs')
    await expect(page.getByRole('heading', { level: 1, name: '代理配置' })).toBeVisible()
    await page.getByRole('button', { name: '新建代理' }).click()
    await page.locator('input[name="name"]').fill('Local Proxy')
    await page.locator('input[name="url"]').fill('http://127.0.0.1:8080')
    await page.getByRole('button', { name: '保存' }).click()
    const proxyRow = rowFor(page, testInfo.project.name, 'Local Proxy')
    await expect(proxyRow).toBeVisible()
    await proxyRow.getByRole('button', { name: '编辑' }).click()
    await page.locator('input[name="name"]').fill('Local Proxy 2')
    await page.getByRole('button', { name: '保存' }).click()
    await expect(rowFor(page, testInfo.project.name, 'Local Proxy 2')).toBeVisible()
    await rowFor(page, testInfo.project.name, 'Local Proxy 2').getByRole('button', { name: '删除' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: '删除' }).click()
    await expect(rowFor(page, testInfo.project.name, 'Local Proxy 2')).toHaveCount(0)
})

test('articles 列表、搜索、详情阅读、批量已读与删除', async ({ page }, testInfo) => {
    await loginUser(page)
    const created = await page.request.post('/api/feeds', {
        headers: { origin: E2E_BASE_URL },
        data: { url: `${rssBaseUrl}/feed.xml`, title: 'Article Feed', isEnabled: true },
    })
    expect(created.ok()).toBeTruthy()

    await page.goto('/articles')
    await expect(page.getByRole('heading', { level: 1, name: '文章列表' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Article One' })).toBeVisible()

    // 搜索
    await page.getByPlaceholder('搜索标题').fill('Article One')
    await page.getByRole('button', { name: '搜索' }).click()
    await expect(page.getByRole('button', { name: 'Article One' })).toBeVisible()

    // 详情（自动标已读）
    await page.getByRole('button', { name: 'Article One' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    await expect(dialog).toContainText('First body')
    await expect(dialog).toContainText('bold')
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()

    // 批量选择并标记未读
    const articleRow = rowFor(page, testInfo.project.name, 'Article One')
    if (testInfo.project.name === 'mobile-390') {
        await articleRow.getByRole('checkbox', { name: '选择文章' }).check()
    } else {
        await articleRow.getByRole('checkbox').first().check()
    }
    await page.locator('.heading-actions').getByRole('button', { name: '标记未读' }).click()
    await expect(page.getByText('已更新 1 篇文章', { exact: true }).first()).toBeVisible()

    // 删除
    await rowFor(page, testInfo.project.name, 'Article One').getByRole('button', { name: '删除' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: '删除' }).click()
    await expect(page.getByText('文章已删除', { exact: true }).first()).toBeVisible()
})

test('工作台统计、个人中心校验与业务页无溢出（默认/深色/英文）', async ({ page }) => {
    await loginUser(page)
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1 })).toContainText('功能测试')
    await expect(page.getByText('数据概览')).toHaveCount(0) // 语义区域通过 aria-label 标注
    await expect(page.locator('[aria-label="数据概览"]')).toBeVisible()
    await page.goto('/personal')
    await expect(page.getByRole('heading', { level: 1, name: '个人中心' })).toBeVisible()
    const passwordInputs = page.locator('input[type="password"]')
    await passwordInputs.nth(0).fill('OldPass123!')
    await passwordInputs.nth(1).fill('NewPass123!')
    await passwordInputs.nth(2).fill('Mismatch123!')
    await page.getByRole('button', { name: '修改密码' }).click()
    await expect(page.getByRole('alert').filter({ hasText: '两次输入的新密码不一致' })).toBeVisible()
    // 成功修改密码路径
    await passwordInputs.nth(0).fill(E2E_PASSWORD)
    await passwordInputs.nth(1).fill('NewPass123!')
    await passwordInputs.nth(2).fill('NewPass123!')
    await page.getByRole('button', { name: '修改密码' }).click()
    await expect(page.getByText('密码已更新', { exact: true }).first()).toBeVisible()

    for (const route of ['/', '/feeds', '/categories', '/articles', '/proxy-configs', '/personal']) {
        await page.goto(route)
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
        expect(overflow, `${route} 横向溢出`).toBe(false)
    }
    await page.context().addCookies([{ name: 'ri-theme', value: 'dark', url: E2E_BASE_URL }])
    for (const route of ['/', '/feeds', '/articles']) {
        await page.goto(route)
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
        expect(overflow, `${route} 深色横向溢出`).toBe(false)
    }
    await page.context().addCookies([{ name: 'ri_locale', value: 'en-US', url: E2E_BASE_URL }])
    for (const route of ['/en-US', '/en-US/feeds', '/en-US/articles']) {
        await page.goto(route)
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
        expect(overflow, `${route} 英文横向溢出`).toBe(false)
    }
})

test('@a11y 业务页面无 serious/critical axe 违规', async ({ page }) => {
    await loginUser(page)
    for (const route of ['/feeds', '/categories', '/articles', '/proxy-configs', '/personal', '/']) {
        await page.goto(route)
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
        const results = await new AxeBuilder({ page }).analyze()
        const serious = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
        expect(serious, `${route}: ${serious.map((v) => `${v.id}(${v.nodes.length})`).join(', ')}`).toEqual([])
    }
})

test('保存业务页面截图证据（默认浅色 zh 全页；feeds/articles 深色与 en-US；桌面/移动）', async ({ page }, testInfo) => {
    await loginUser(page)
    const dir = path.resolve('artifacts/ui-validation/2026-12-21-s1.4')
    mkdirSync(dir, { recursive: true })
    const created = await page.request.post('/api/feeds', {
        headers: { origin: E2E_BASE_URL },
        data: { url: `${rssBaseUrl}/feed.xml`, title: 'Visual Feed', isEnabled: true },
    })
    expect(created.ok()).toBeTruthy()
    const shots = [
        ['/feeds', 'feeds-zh-light'],
        ['/categories', 'categories-zh-light'],
        ['/articles', 'articles-zh-light'],
        ['/proxy-configs', 'proxy-zh-light'],
        ['/personal', 'personal-zh-light'],
    ] as const
    for (const [route, name] of shots) {
        await page.goto(route)
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
        await page.waitForTimeout(350)
        await page.screenshot({ path: path.join(dir, `${testInfo.project.name}-${name}.png`), fullPage: true })
    }
    await page.context().addCookies([{ name: 'ri-theme', value: 'dark', url: E2E_BASE_URL }])
    for (const [route, name] of [['/feeds', 'feeds-zh-dark'], ['/articles', 'articles-zh-dark'], ['/en-US/feeds', 'feeds-en-dark']] as const) {
        await page.goto(route)
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
        await page.waitForTimeout(350)
        await page.screenshot({ path: path.join(dir, `${testInfo.project.name}-${name}.png`), fullPage: true })
    }
})
