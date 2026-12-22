import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import path from 'node:path'
import Database from 'better-sqlite3'
import { expect, test } from '@playwright/test'
import { E2E_BASE_URL, E2E_DB_PATH, ensureDatabase } from './helpers/e2e-env'
import { loginUser, rowFor, rssBaseUrl, startRssFixture, stopRssFixture } from './helpers/rss-fixture'

let hookServer: Server
let hookUrl = ''

test.beforeAll(async () => {
    await startRssFixture()
    hookServer = createServer((req, res) => {
        req.resume()
        req.on('end', () => {
            res.writeHead(200, { 'content-type': 'application/json' })
            res.end(JSON.stringify({ accepted: true, token: 'e2e-secret-token' }))
        })
    })
    await new Promise<void>((resolve) => hookServer.listen(0, '127.0.0.1', () => resolve()))
    const address = hookServer.address()
    const port = typeof address === 'object' && address ? address.port : 0
    hookUrl = `http://127.0.0.1:${port}/hook`
})

test.afterAll(async () => {
    await stopRssFixture()
    await new Promise<void>((resolve) => hookServer?.close(() => resolve()))
})

test.beforeEach(async ({ request }) => {
    await ensureDatabase(request)
})

test('hooks 页面创建、编辑、删除 Hook', async ({ page }, testInfo) => {
    await loginUser(page)
    await page.goto('/hooks')
    await expect(page.getByRole('heading', { level: 1, name: 'Hook 管理' })).toBeVisible()

    await page.getByRole('button', { name: '新建 Hook' }).click()
    await page.locator('input[name="name"]').fill('E2E Webhook')
    await page.locator('input[name="webhookUrl"]').fill(hookUrl)
    await page.getByRole('button', { name: '保存' }).click()
    const row = rowFor(page, testInfo.project.name, 'E2E Webhook')
    await expect(row).toBeVisible()

    await row.getByRole('button', { name: '编辑' }).click()
    await page.locator('input[name="name"]').fill('E2E Webhook Renamed')
    await page.getByRole('button', { name: '保存' }).click()
    const renamed = rowFor(page, testInfo.project.name, 'E2E Webhook Renamed')
    await expect(renamed).toBeVisible()

    await renamed.getByRole('button', { name: '删除' }).click()
    const confirm = page.getByRole('alertdialog')
    await expect(confirm).toBeVisible()
    await confirm.getByRole('button', { name: '删除' }).click()
    await expect(rowFor(page, testInfo.project.name, 'E2E Webhook Renamed')).toHaveCount(0)
})

test('custom-queries 页面创建、复制/访问 URL、编辑与删除', async ({ page }, testInfo) => {
    await loginUser(page)
    const feedResponse = await page.request.post('/api/feeds', {
        headers: { origin: E2E_BASE_URL },
        data: { url: `${rssBaseUrl}/feed.xml`, title: 'E2E Query Feed' },
    })
    expect(feedResponse.ok()).toBeTruthy()

    await page.goto('/custom-queries')
    await expect(page.getByRole('heading', { level: 1, name: '自定义查询' })).toBeVisible()
    await page.getByRole('button', { name: '新建查询' }).click()
    await page.locator('input[name="name"]').fill('E2E Query')
    await page.getByRole('button', { name: '保存' }).click()

    const urlInput = page.locator('#latest-custom-query-url')
    await expect(urlInput).toBeVisible()
    const queryUrl = await urlInput.inputValue()
    expect(queryUrl).toContain('/api/custom-query/rss/')

    const publicUrl = new URL(queryUrl)
    const feedRes = await page.request.get(`${publicUrl.pathname}${publicUrl.search}`)
    expect(feedRes.status()).toBe(200)
    expect(feedRes.headers()['content-type']).toContain('application/xml')
    expect(await feedRes.text()).toContain('<rss version="2.0"')

    const row = rowFor(page, testInfo.project.name, 'E2E Query')
    await expect(row).toBeVisible()
    await row.getByRole('button', { name: '编辑' }).click()
    await page.locator('input[name="name"]').fill('E2E Query Renamed')
    await page.getByRole('button', { name: '保存' }).click()
    await expect(rowFor(page, testInfo.project.name, 'E2E Query Renamed')).toBeVisible()
    expect(await urlInput.inputValue()).toBe(queryUrl)

    await rowFor(page, testInfo.project.name, 'E2E Query Renamed').getByRole('button', { name: '删除' }).click()
    const confirm = page.getByRole('alertdialog')
    await expect(confirm).toBeVisible()
    await confirm.getByRole('button', { name: '删除' }).click()
    await expect(rowFor(page, testInfo.project.name, 'E2E Query Renamed')).toHaveCount(0)
})

test('hook-logs 页面查看脱敏日志详情', async ({ page }, testInfo) => {
    const email = await loginUser(page)
    const feedRes = await page.request.post('/api/feeds', {
        headers: { origin: E2E_BASE_URL },
        data: { url: `${rssBaseUrl}/feed2.xml`, title: 'E2E Log Feed' },
    })
    expect(feedRes.ok()).toBeTruthy()
    const feed = await feedRes.json() as { data: { id: string } }
    const hookRes = await page.request.post('/api/hooks', {
        headers: { origin: E2E_BASE_URL },
        data: {
            name: 'E2E Log Hook',
            type: 'webhook',
            config: { url: hookUrl, method: 'POST', timeout: 30 },
            filter: {},
            filterout: {},
            feedIds: [feed.data.id],
        },
    })
    expect(hookRes.ok()).toBeTruthy()
    // 更新为新的 RSS 路径，刷新后产生新文章并触发 Webhook
    await page.request.put(`/api/feeds/${feed.data.id}`, {
        headers: { origin: E2E_BASE_URL },
        data: { url: `${rssBaseUrl}/feed3.xml` },
    })
    await page.request.post(`/api/feeds/${feed.data.id}/refresh`, {
        headers: { origin: E2E_BASE_URL },
    })
    await expect.poll(async () => {
        const res = await page.request.get('/api/hook-logs?page=1&limit=10')
        if (!res.ok()) {
            return 0
        }
        const body = await res.json() as { data?: { total?: number } }
        return body.data?.total ?? 0
    }, { timeout: 15000 }).toBeGreaterThan(0)

    await page.goto('/hook-logs')
    await expect(page.getByRole('heading', { level: 1, name: 'Hook 日志' })).toBeVisible()
    const row = rowFor(page, testInfo.project.name, 'E2E Log Hook')
    await expect(row).toBeVisible()
    await row.getByRole('button', { name: '查看详情' }).click()
    const drawer = page.getByRole('dialog')
    await expect(drawer).toBeVisible()
    await expect(drawer.getByRole('heading', { name: '日志详情' })).toBeVisible()
    await expect(drawer).toContainText('[REDACTED]')
    await expect(drawer).toContainText('E2E Log Hook')
    expect(email).toContain('@example.com')
})

test('resources 页面列表、脱敏与删除确认', async ({ page }, testInfo) => {
    const email = await loginUser(page)
    const db = new Database(E2E_DB_PATH)
    let userId = ''
    try {
        const user = db.prepare('SELECT id FROM user WHERE email = ?').get(email) as { id?: string } | undefined
        userId = user?.id ?? ''
    } finally {
        db.close()
    }
    expect(userId).toBeTruthy()
    const resourceDir = path.resolve('test/.tmp/e2e-resources')
    mkdirSync(resourceDir, { recursive: true })
    const filePath = path.join(resourceDir, `e2e-resource-${Date.now()}.bin`)
    writeFileSync(filePath, 'resource')
    const resourceId = `res-${Date.now()}`
    const db2 = new Database(E2E_DB_PATH)
    try {
        const now = new Date().toISOString()
        db2.prepare('INSERT INTO resource (id, created_at, updated_at, user_id, url, name, path, type, size, hash, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
            resourceId,
            now,
            now,
            userId,
            'https://example.com/e2e.bin',
            'E2E Resource',
            filePath,
            'application/octet-stream',
            8,
            'e2e-hash',
            'success',
        )
    } finally {
        db2.close()
    }

    await page.goto('/resources')
    await expect(page.getByRole('heading', { level: 1, name: '资源管理' })).toBeVisible()
    const row = rowFor(page, testInfo.project.name, 'E2E Resource')
    await expect(row).toBeVisible()
    await expect(row).not.toContainText('e2e-resource-')
    await row.getByRole('button', { name: '删除' }).click()
    const confirm = page.getByRole('alertdialog')
    await expect(confirm).toBeVisible()
    await confirm.getByRole('button', { name: '删除' }).click()
    await expect(rowFor(page, testInfo.project.name, 'E2E Resource')).toHaveCount(0)
    expect(existsSync(filePath)).toBe(false)
})
