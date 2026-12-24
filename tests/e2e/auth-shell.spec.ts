import { expect, test } from '@playwright/test'
import { E2E_BASE_URL, E2E_PASSWORD, collectPageErrors, ensureDatabase, uniqueEmail } from './helpers/e2e-env'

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

async function signInWithBrowserApi(page: import('@playwright/test').Page, email: string): Promise<void> {
    const response = await page.request.post('/api/auth/sign-in/email', {
        headers: { origin: E2E_BASE_URL },
        data: { email, password: E2E_PASSWORD },
    })
    if (!response.ok()) {
        throw new Error(`测试登录失败: ${response.status()} ${await response.text()}`)
    }
}

test('未登录访问首页跳转登录，完成注册、退出与重新登录', async ({ page }, testInfo) => {
    const errors = collectPageErrors(page)
    const email = uniqueEmail('auth-flow')
    const name = '流程用户'

    await page.goto('/')
    await expect(page).toHaveURL(/\/login\?redirect=/)
    expect(new URL(page.url()).searchParams.get('redirect')).toBe('/')
    await expect(page.getByRole('heading', { level: 1, name: '登录' })).toBeVisible()
    expect(await page.locator('html').getAttribute('lang')).toBe('zh-CN')

    await page.getByRole('link', { name: '创建账号' }).click()
    await expect(page).toHaveURL(/\/register(?:\?|$)/)
    await expect(page.getByRole('heading', { level: 1, name: '创建账号' })).toBeVisible()

    await page.getByRole('textbox', { name: '名称', exact: true }).fill(name)
    await page.getByRole('textbox', { name: '邮箱', exact: true }).fill(email)
    await page.getByRole('textbox', { name: '密码', exact: true }).fill(E2E_PASSWORD)
    await page.getByRole('textbox', { name: '确认密码', exact: true }).fill(E2E_PASSWORD)
    await page.getByRole('button', { name: '注册' }).click()

    await expect(page).toHaveURL(/\/$/)
    await expect(page.getByRole('heading', { level: 1 })).toContainText(name)
    if (testInfo.project.name === 'desktop-1440') {
        await expect(page.getByRole('complementary').getByRole('link', { name: '首页' })).toHaveAttribute('aria-current', 'page')
    } else {
        await expect(page.getByRole('button', { name: '打开导航菜单' })).toBeVisible()
    }

    await page.getByRole('button', { name: '退出登录' }).click()
    const confirmDialog = page.getByRole('alertdialog')
    await expect(confirmDialog).toBeVisible()
    await expect(confirmDialog.getByText('确认退出登录？')).toBeVisible()
    await confirmDialog.getByRole('button', { name: '退出登录' }).click()

    await expect(page).toHaveURL(/\/login(?:\?|$)/)
    await expect(page.getByRole('heading', { level: 1, name: '登录' })).toBeVisible()

    await page.getByRole('textbox', { name: '邮箱', exact: true }).fill(email)
    await page.getByRole('textbox', { name: '密码', exact: true }).fill(E2E_PASSWORD)
    await page.getByRole('button', { name: '登录' }).click()

    await expect(page).toHaveURL(/\/$/)
    await expect(page.getByRole('heading', { level: 1 })).toContainText(name)
    expect(errors).toEqual([])
})

test('登录后回跳安全的 redirect，非法 redirect 回退首页', async ({ page }) => {
    const email = uniqueEmail('redirect')
    await registerViaApi(email, '重定向用户')

    await page.goto('/login?redirect=%2Ffeeds')
    await page.getByRole('textbox', { name: '邮箱', exact: true }).fill(email)
    await page.getByRole('textbox', { name: '密码', exact: true }).fill(E2E_PASSWORD)
    await page.getByRole('button', { name: '登录' }).click()
    await expect(page).toHaveURL(/\/feeds$/)
    await expect(page.getByRole('heading', { level: 1, name: '订阅管理' })).toBeVisible()

    await page.context().clearCookies()

    await page.goto('/login?redirect=//evil.example.com')
    await page.getByRole('textbox', { name: '邮箱', exact: true }).fill(email)
    await page.getByRole('textbox', { name: '密码', exact: true }).fill(E2E_PASSWORD)
    await page.getByRole('button', { name: '登录' }).click()
    await expect(page).toHaveURL(/\/$/)
})

test('未登录访问英文受保护页面跳转英文登录页并保留 locale', async ({ page }) => {
    await page.goto('/en-US/feeds')
    await expect(page).toHaveURL(/\/en-US\/login\?redirect=/)
    expect(new URL(page.url()).searchParams.get('redirect')).toBe('/en-US/feeds')
    await expect(page.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible()
    expect(await page.locator('html').getAttribute('lang')).toBe('en-US')
})

test('注册与登录表单校验、重复邮箱与错误凭据提示', async ({ page }) => {
    await page.goto('/register')
    await page.getByRole('button', { name: '注册' }).click()
    await expect(page.getByRole('alert').filter({ hasText: '请输入名称' })).toBeVisible()
    await expect(page.getByRole('alert').filter({ hasText: '请输入邮箱' })).toBeVisible()
    await expect(page.getByRole('alert').filter({ hasText: '请输入密码' })).toBeVisible()
    await expect(page.getByRole('alert').filter({ hasText: '请再次输入密码' })).toBeVisible()
    await expect(page).toHaveURL(/\/register$/)

    const mismatchEmail = uniqueEmail('mismatch')
    await page.getByRole('textbox', { name: '名称', exact: true }).fill('校验用户')
    await page.getByRole('textbox', { name: '邮箱', exact: true }).fill(mismatchEmail)
    await page.getByRole('textbox', { name: '密码', exact: true }).fill(E2E_PASSWORD)
    await page.getByRole('textbox', { name: '确认密码', exact: true }).fill('DifferentPass123!')
    await page.getByRole('button', { name: '注册' }).click()
    await expect(page.getByRole('alert').filter({ hasText: '两次输入的密码不一致' })).toBeVisible()
    await expect(page).toHaveURL(/\/register$/)

    const email = uniqueEmail('duplicate')
    await registerViaApi(email, '已存在用户')

    await page.goto('/register')
    await page.getByRole('textbox', { name: '名称', exact: true }).fill('重复用户')
    await page.getByRole('textbox', { name: '邮箱', exact: true }).fill(email)
    await page.getByRole('textbox', { name: '密码', exact: true }).fill(E2E_PASSWORD)
    await page.getByRole('textbox', { name: '确认密码', exact: true }).fill(E2E_PASSWORD)
    await page.getByRole('button', { name: '注册' }).click()
    await expect(page.getByText('该邮箱已注册，请直接登录或使用其他邮箱')).toBeVisible()
    await expect(page).toHaveURL(/\/register$/)

    await page.goto('/login')
    await page.getByRole('textbox', { name: '邮箱', exact: true }).fill(email)
    await page.getByRole('textbox', { name: '密码', exact: true }).fill('WrongPassword123!')
    await page.getByRole('button', { name: '登录' }).click()
    await expect(page.getByText('邮箱或密码错误')).toBeVisible()
    await expect(page).toHaveURL(/\/login$/)
})

test('登录态访问登录/注册页会跳转首页，isAdmin 派生并展示管理分组', async ({ page }) => {
    const email = uniqueEmail('admin')
    await registerViaApi(email, '管理员用户')
    const Database = (await import('better-sqlite3')).default
    const { default: path } = await import('node:path')
    const sqlite = new Database(path.resolve(process.cwd(), 'test/.tmp/e2e.db'))
    try {
        sqlite.prepare('UPDATE "user" SET role = ? WHERE email = ?').run('admin', email)
    } finally {
        sqlite.close()
    }
    await signInWithBrowserApi(page, email)

    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1 })).toContainText('管理员用户')
    await expect(page.getByText('管理员', { exact: true }).first()).toBeVisible()
    const isDesktop = page.viewportSize()?.width ? page.viewportSize()!.width >= 1024 : false
    if (isDesktop) {
        await expect(page.getByRole('complementary').getByText('用户管理')).toBeVisible()
    }

    await page.goto('/about')
    await expect(page.getByRole('heading', { level: 1, name: '关于' })).toBeVisible()

    await page.goto('/login')
    await expect(page).toHaveURL(/\/$/)
})

test('应用壳导航、侧边栏与移动抽屉交互', async ({ page }, testInfo) => {
    const errors = collectPageErrors(page)
    const email = uniqueEmail('shell')
    await registerViaApi(email, '壳层用户')
    await signInWithBrowserApi(page, email)

    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1 })).toContainText('壳层用户')
    await expect(page.getByRole('main')).toBeVisible()
    await expect(page.getByRole('banner')).toBeVisible()
    await expect(page.getByRole('link', { name: '跳到主要内容' })).toHaveCount(1)

    const isDesktop = testInfo.project.name === 'desktop-1440'
    if (isDesktop) {
        const sidebar = page.getByRole('complementary')
        await expect(sidebar).toBeVisible()
        await expect(sidebar.getByText('用户管理')).toHaveCount(0)
        await expect(sidebar.getByRole('link', { name: '订阅源' })).not.toHaveAttribute('aria-current', 'page')
        await page.getByRole('link', { name: '订阅源' }).first().click()
        await expect(page).toHaveURL(/\/feeds$/)
        await expect(page.getByRole('link', { name: '订阅源' }).first()).toHaveAttribute('aria-current', 'page')

        await page.goto('/')
        await page.getByRole('button', { name: '折叠侧边栏' }).click()
        await expect(page.getByRole('complementary')).toHaveClass(/app-sidebar--collapsed/)
        await page.getByRole('button', { name: '展开侧边栏' }).click()
        await expect(page.getByRole('complementary')).not.toHaveClass(/app-sidebar--collapsed/)
    } else {
        await expect(page.getByRole('button', { name: '打开导航菜单' })).toBeVisible()
        if (testInfo.project.name === 'mobile-390') {
            const headerButtonHeights = await page.locator('header button').evaluateAll((buttons) => (
                buttons
                    .map((button) => button.getBoundingClientRect())
                    .filter((rect) => rect.width > 0 && rect.height > 0)
                    .map((rect) => rect.height)
            ))
            expect(headerButtonHeights.length).toBeGreaterThan(2)
            expect(Math.min(...headerButtonHeights)).toBeGreaterThanOrEqual(44)
        }
        await page.getByRole('button', { name: '打开导航菜单' }).click()
        const drawer = page.getByRole('dialog')
        await expect(drawer).toBeVisible()
        await expect(drawer.getByRole('link', { name: '订阅源' })).toBeVisible()
        await page.keyboard.press('Escape')
        await expect(drawer).toBeHidden()
        await expect(page.getByRole('button', { name: '打开导航菜单' })).toBeFocused()

        await page.getByRole('button', { name: '打开导航菜单' }).click()
        await drawer.getByRole('link', { name: '订阅源' }).click()
        await expect(page).toHaveURL(/\/feeds$/)
        await expect(page.getByRole('dialog')).toBeHidden()
    }

    for (const path of ['/', '/login', '/register', '/about']) {
        await page.goto(path)
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
        expect(overflow, `${path} 不应出现横向溢出`).toBe(false)
    }
    expect(errors).toEqual([])
})

test('个人中心修改密码成功并可用新密码登录', async ({ page }) => {
    const email = uniqueEmail('change-pwd')
    await registerViaApi(email, '改密用户')
    await signInWithBrowserApi(page, email)

    await page.goto('/personal')
    await expect(page.getByRole('heading', { level: 1, name: '个人中心' })).toBeVisible()
    await page.locator('input[name="currentPassword"]').fill(E2E_PASSWORD)
    await page.locator('input[name="newPassword"]').fill('NewPass123!')
    await page.locator('input[name="confirmPassword"]').fill('NewPass123!')
    await page.getByRole('button', { name: '修改密码' }).click()
    await expect(page.getByText('密码已更新').first()).toBeVisible()

    const login = await page.request.post('/api/auth/sign-in/email', {
        headers: { origin: E2E_BASE_URL },
        data: { email, password: 'NewPass123!' },
    })
    expect(login.ok()).toBeTruthy()
})

test('未配置 OIDC 时隐藏第三方入口，OAuth 错误提示本地化，个人资料可编辑', async ({ page }) => {
    const errors = collectPageErrors(page)
    const providers = await page.request.get('/api/auth-providers')
    expect(providers.ok()).toBeTruthy()
    expect((await providers.json() as { data: { providers: unknown[] } }).data.providers).toEqual([])

    await page.goto('/login')
    await expect(page.getByRole('heading', { level: 1, name: '登录' })).toBeVisible()
    await expect(page.getByText('或使用第三方登录')).toHaveCount(0)
    await page.goto('/register')
    await expect(page.getByRole('heading', { level: 1, name: '创建账号' })).toBeVisible()
    await expect(page.getByText('或使用第三方登录')).toHaveCount(0)

    await page.goto('/login?error=account_not_linked')
    await expect(page.getByRole('alert').filter({ hasText: '尚未绑定此登录方式' })).toBeVisible()

    const email = uniqueEmail('profile')
    await registerViaApi(email, '资料用户')
    await signInWithBrowserApi(page, email)
    await page.goto('/personal')
    await expect(page.getByRole('heading', { level: 1, name: '个人中心' })).toBeVisible()
    const nameInput = page.locator('input[name="displayName"]')
    await expect(nameInput).toHaveValue('资料用户')
    await nameInput.fill('')
    await page.getByRole('button', { name: '保存' }).click()
    await expect(page.getByRole('alert').filter({ hasText: '请输入显示名称' })).toBeVisible()
    await nameInput.fill('更新后的名称')
    await page.getByRole('button', { name: '保存' }).click()
    await expect(page.getByText('个人资料已保存', { exact: true }).first()).toBeVisible()
    await page.reload()
    await expect(page.locator('input[name="displayName"]')).toHaveValue('更新后的名称')
    await expect(page.getByText('更新后的名称').first()).toBeVisible()
    expect(errors).toEqual([])
})
