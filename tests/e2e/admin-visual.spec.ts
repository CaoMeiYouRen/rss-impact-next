import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { expect, test } from '@playwright/test'
import { ensureDatabase } from './helpers/e2e-env'
import { loginAdmin } from './helpers/rss-fixture'

test.beforeEach(async ({ request }) => {
    await ensureDatabase(request)
})

const adminPages = [
    { path: '/admin/users', slug: 'admin-users' },
    { path: '/admin/system', slug: 'admin-system' },
    { path: '/admin/daily-count', slug: 'admin-daily-count' },
]

test('管理端页面截图与浅/深 + 中/英响应式无横向溢出', async ({ page }, testInfo) => {
    const outputDir = path.resolve('artifacts/ui-validation/2026-12-24-3a')
    mkdirSync(outputDir, { recursive: true })
    await loginAdmin(page)
    const screenshot = async (name: string) => {
        await page.waitForTimeout(250)
        await page.screenshot({ path: path.join(outputDir, `${testInfo.project.name}-${name}.png`), fullPage: true })
    }
    const expectNoOverflow = async (label: string) => {
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
        expect(overflow, `${label} 横向溢出`).toBe(false)
    }

    for (const item of adminPages) {
        await page.goto(item.path)
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
        await expectNoOverflow(`${item.path} zh-light`)
        await screenshot(`${item.slug}-zh-light`)
    }

    await page.goto('/admin/users')
    await page.getByTestId('theme-toggle').click()
    await page.getByRole('menuitemradio', { name: '深色' }).click()
    for (const item of adminPages) {
        await page.goto(item.path)
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
        await expectNoOverflow(`${item.path} zh-dark`)
        await screenshot(`${item.slug}-zh-dark`)
    }

    await page.goto('/admin/users')
    await page.getByTestId('language-switcher').getByRole('button').click()
    await page.getByRole('menuitemradio').filter({ hasNotText: '中文' }).first().click()
    await expect(page).toHaveURL(/\/en-US\/admin\/users$/)
    for (const item of adminPages) {
        await page.goto(`/en-US${item.path}`)
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
        await expectNoOverflow(`${item.path} en-dark`)
        await screenshot(`${item.slug}-en-dark`)
    }
})
