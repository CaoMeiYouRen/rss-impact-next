import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { expect, test } from '@playwright/test'
import { ensureDatabase } from './helpers/e2e-env'
import { loginUser } from './helpers/rss-fixture'

test.beforeEach(async ({ request }) => {
    await ensureDatabase(request)
})

const stage2Pages = [
    { path: '/hooks', slug: 'hooks' },
    { path: '/custom-queries', slug: 'custom-queries' },
    { path: '/resources', slug: 'resources' },
    { path: '/hook-logs', slug: 'hook-logs' },
]

test('阶段 2 页面截图与浅/深 + 中/英响应式无横向溢出', async ({ page }, testInfo) => {
    const outputDir = path.resolve('artifacts/ui-validation/2026-12-22-stage2')
    mkdirSync(outputDir, { recursive: true })
    await loginUser(page)
    const screenshot = async (name: string) => {
        await page.waitForTimeout(250)
        await page.screenshot({ path: path.join(outputDir, `${testInfo.project.name}-${name}.png`), fullPage: true })
    }
    const expectNoOverflow = async (label: string) => {
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
        expect(overflow, `${label} 横向溢出`).toBe(false)
    }

    for (const item of stage2Pages) {
        await page.goto(item.path)
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
        await expectNoOverflow(`${item.path} zh-light`)
        await screenshot(`${item.slug}-zh-light`)
    }

    await page.goto('/hooks')
    await page.getByTestId('theme-toggle').click()
    await page.getByRole('menuitemradio', { name: '深色' }).click()
    for (const item of stage2Pages) {
        await page.goto(item.path)
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
        await expectNoOverflow(`${item.path} zh-dark`)
        await screenshot(`${item.slug}-zh-dark`)
    }

    await page.goto('/hooks')
    await page.getByTestId('language-switcher').getByRole('button').click()
    await page.getByRole('menuitemradio').filter({ hasNotText: '中文' }).first().click()
    await expect(page).toHaveURL(/\/en-US\/hooks$/)
    for (const item of stage2Pages) {
        await page.goto(`/en-US${item.path}`)
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
        await expectNoOverflow(`${item.path} en-dark`)
        await screenshot(`${item.slug}-en-dark`)
    }
})
