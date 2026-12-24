import { expect, test } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { E2E_BASE_URL, E2E_PASSWORD, collectPageErrors, ensureDatabase, uniqueEmail } from './helpers/e2e-env'
import { loginAdmin, loginUser } from './helpers/rss-fixture'

test.beforeEach(async ({ request }) => {
    await ensureDatabase(request)
})

async function registerViaApi(email: string, name = 'E2E User'): Promise<void> {
    const response = await fetch(`${E2E_BASE_URL}/api/auth/sign-up/email`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: E2E_BASE_URL },
        body: JSON.stringify({ name, email, password: E2E_PASSWORD }),
    })
    if (!response.ok) {
        throw new Error(`注册测试用户失败: ${response.status} ${await response.text()}`)
    }
}

async function expectNoSeriousAxeViolations(page: import('@playwright/test').Page, label: string): Promise<void> {
    const results = await new AxeBuilder({ page }).analyze()
    const serious = results.violations.filter((violation) => violation.impact === 'serious' || violation.impact === 'critical')
    expect(serious, `${label} axe serious/critical violations: ${serious.map((v) => `${v.id}(${v.nodes.length})`).join(', ')}`).toEqual([])
}

test('三态主题可切换、持久化并跟随系统偏好', async ({ page }) => {
    await page.goto('/login')
    await expect(page.locator('html')).not.toHaveClass(/dark/)

    const themeToggle = page.getByTestId('theme-toggle')
    await themeToggle.click()
    await page.getByRole('menuitemradio', { name: '深色' }).click()
    await expect(page.locator('html')).toHaveClass(/dark/)
    expect(await page.evaluate(() => localStorage.getItem('ri-theme'))).toBe('dark')
    expect((await page.context().cookies()).find((cookie) => cookie.name === 'ri-theme')?.value).toBe('dark')
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--caomei-color-bg').trim())).toBe('#0b0b0d')

    await page.reload()
    await expect(page.locator('html')).toHaveClass(/dark/)
    await expect.poll(() => page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(11, 11, 13)')

    await page.getByTestId('theme-toggle').click()
    await page.getByRole('menuitemradio', { name: '浅色' }).click()
    await expect(page.locator('html')).not.toHaveClass(/dark/)
    await expect(page.locator('html')).toHaveClass(/light/)
    await expect.poll(() => page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(255, 255, 255)')

    await page.emulateMedia({ colorScheme: 'dark' })
    await page.getByTestId('theme-toggle').click()
    await page.getByRole('menuitemradio', { name: '跟随系统' }).click()
    await expect(page.locator('html')).toHaveAttribute('data-scheme', 'auto')
    await expect(page.locator('html')).toHaveClass(/dark/)

    await page.emulateMedia({ colorScheme: 'light' })
    await expect(page.locator('html')).not.toHaveClass(/dark/)
    await expect(page.locator('html')).toHaveAttribute('data-scheme', 'auto')
})

test('语言切换保持当前路由并同步 html lang 与 caomei-ui 文案', async ({ page }) => {
    await page.goto('/login')
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
    await expect(page.getByRole('heading', { level: 1, name: '登录' })).toBeVisible()

    const switcher = page.getByTestId('language-switcher')
    await switcher.getByRole('button').click()
    const options = page.getByRole('menuitemradio')
    const englishOption = options.filter({ hasNotText: '中文' })
    await englishOption.first().click()
    await expect(page).toHaveURL(/\/en-US\/login$/)
    await expect(page.locator('html')).toHaveAttribute('lang', 'en-US')
    await expect(page.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible()
    expect((await page.context().cookies()).find((cookie) => cookie.name === 'ri_locale')?.value).toBe('en-US')

    await switcher.getByRole('button').click()
    const chineseOption = page.getByRole('menuitemradio').filter({ hasText: /中文|Chinese/ }).first()
    await chineseOption.click()
    await expect(page).toHaveURL(/\/login$/)
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
    await expect(page.getByRole('heading', { level: 1, name: '登录' })).toBeVisible()
})

test('@a11y 公开认证页与关于页无 serious/critical axe 违规', async ({ page }) => {
    for (const path of ['/login', '/register', '/en-US/login', '/about']) {
        await page.goto(path)
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
        await expectNoSeriousAxeViolations(page, path)
    }
})

test('@a11y 登录后应用壳与首页无 serious/critical axe 违规', async ({ page }) => {
    const email = uniqueEmail('a11y')
    await registerViaApi(email, '无障碍用户')
    const signIn = await page.request.post('/api/auth/sign-in/email', {
        headers: { origin: E2E_BASE_URL },
        data: { email, password: E2E_PASSWORD },
    })
    expect(signIn.ok()).toBeTruthy()

    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1 })).toContainText('无障碍用户')
    await expectNoSeriousAxeViolations(page, '/')

    await page.goto('/personal')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expectNoSeriousAxeViolations(page, '/personal')
})

test('@a11y 阶段 2 新页面无 serious/critical axe 违规', async ({ page }) => {
    await loginUser(page)
    for (const path of ['/hooks', '/custom-queries', '/resources', '/hook-logs']) {
        await page.goto(path)
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
        await expectNoSeriousAxeViolations(page, path)
    }
})

test('@a11y 管理端页面无 serious/critical axe 违规', async ({ page }) => {
    await loginAdmin(page)
    for (const path of ['/admin/users', '/admin/system', '/admin/daily-count']) {
        await page.goto(path)
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
        await expectNoSeriousAxeViolations(page, path)
    }
})

test('页面无新增 console/page error 且无横向溢出', async ({ page }) => {
    const errors = collectPageErrors(page)
    for (const path of ['/login', '/register', '/en-US/login', '/about']) {
        await page.goto(path)
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
        expect(overflow, `${path} 横向溢出`).toBe(false)
    }
    expect(errors).toEqual([])
})
