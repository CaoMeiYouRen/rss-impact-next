import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { expect, test } from '@playwright/test'
import { E2E_BASE_URL, E2E_PASSWORD, ensureDatabase, uniqueEmail } from './helpers/e2e-env'

test.beforeEach(async ({ request }) => {
    await ensureDatabase(request)
})

test('保存登录页与首页的桌面/移动 × 浅/深 × 中/英截图证据', async ({ page }, testInfo) => {
    const outputDir = path.resolve('artifacts/ui-validation/2026-12-21-s1.1')
    mkdirSync(outputDir, { recursive: true })
    const prefix = testInfo.project.name
    const screenshot = async (name: string) => {
        await page.waitForTimeout(350)
        await page.screenshot({ path: path.join(outputDir, `${prefix}-${name}.png`), fullPage: true })
    }

    // 未登录：登录页（zh/en × light/dark）
    await page.goto('/login')
    await expect(page.getByRole('heading', { level: 1, name: '登录' })).toBeVisible()
    await screenshot('login-zh-light')

    await page.getByTestId('theme-toggle').click()
    await page.getByRole('menuitemradio', { name: '深色' }).click()
    await screenshot('login-zh-dark')

    await page.getByTestId('language-switcher').getByRole('button').click()
    await page.getByRole('menuitemradio').filter({ hasNotText: '中文' }).first().click()
    await expect(page).toHaveURL(/\/en-US\/login$/)
    await expect(page.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible()
    await screenshot('login-en-dark')

    await page.getByTestId('theme-toggle').click()
    await page.getByRole('menuitemradio', { name: 'Light' }).click()
    await screenshot('login-en-light')

    // 登录后：首页（en/zh × light/dark）
    const email = uniqueEmail('visual')
    const registerResponse = await fetch(`${E2E_BASE_URL}/api/auth/sign-up/email`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: E2E_BASE_URL },
        body: JSON.stringify({ name: '视觉用户', email, password: E2E_PASSWORD }),
    })
    expect(registerResponse.ok).toBeTruthy()
    const signInResponse = await page.request.post('/api/auth/sign-in/email', {
        headers: { origin: E2E_BASE_URL },
        data: { email, password: E2E_PASSWORD },
    })
    expect(signInResponse.ok()).toBeTruthy()

    await page.goto('/en-US')
    await expect(page.getByRole('heading', { level: 1 })).toContainText('视觉用户')
    await screenshot('home-en-light')

    await page.getByTestId('theme-toggle').click()
    await page.getByRole('menuitemradio', { name: 'Dark' }).click()
    await screenshot('home-en-dark')

    await page.getByTestId('language-switcher').getByRole('button').click()
    await page.getByRole('menuitemradio').filter({ hasText: /中文|Chinese/ }).first().click()
    await expect(page).toHaveURL(/\/$/)
    await screenshot('home-zh-dark')

    await page.getByTestId('theme-toggle').click()
    await page.getByRole('menuitemradio', { name: '浅色' }).click()
    await screenshot('home-zh-light')
})
