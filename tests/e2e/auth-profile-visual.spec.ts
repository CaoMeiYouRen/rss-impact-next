import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { expect, test } from '@playwright/test'
import { ensureDatabase } from './helpers/e2e-env'
import { loginUser } from './helpers/rss-fixture'

test.beforeEach(async ({ request }) => {
    await ensureDatabase(request)
})

test('个人资料页截图与浅/深 + 中/英响应式无横向溢出', async ({ page }, testInfo) => {
    const outputDir = path.resolve('artifacts/ui-validation/2026-12-24-3b')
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

    await page.goto('/personal')
    await expect(page.getByRole('heading', { level: 1, name: '个人中心' })).toBeVisible()
    await expectNoOverflow('/personal zh-light')
    await screenshot('personal-zh-light')

    await page.getByTestId('theme-toggle').click()
    await page.getByRole('menuitemradio', { name: '深色' }).click()
    await expect(page.locator('html')).toHaveClass(/dark/)
    await expectNoOverflow('/personal zh-dark')
    await screenshot('personal-zh-dark')

    await page.getByTestId('language-switcher').getByRole('button').click()
    await page.getByRole('menuitemradio').filter({ hasNotText: '中文' }).first().click()
    await expect(page).toHaveURL(/\/en-US\/personal$/)
    await expect(page.getByRole('heading', { level: 1, name: 'Profile' })).toBeVisible()
    await expectNoOverflow('/personal en-dark')
    await screenshot('personal-en-dark')
})
