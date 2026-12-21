import { expect, test } from '@playwright/test'
import { ensureDatabase } from './helpers/e2e-env'
import { loginUser, rssBaseUrl, rowFor, startRssFixture, stopRssFixture } from './helpers/rss-fixture'

test.beforeAll(startRssFixture)
test.afterAll(stopRssFixture)
test.beforeEach(async ({ request }) => {
    await ensureDatabase(request)
})

test('feeds 快速添加、编辑、启停、刷新、OPML 导入导出与删除', async ({ page }, testInfo) => {
    await loginUser(page)
    await page.goto('/feeds')
    await expect(page.getByRole('heading', { level: 1, name: '订阅管理' })).toBeVisible()

    // 快速添加预览 -> 创建（fixture RSS 首次抓取）
    await page.locator('input[name="quickUrl"]').fill(`${rssBaseUrl}/feed.xml`)
    await page.getByRole('button', { name: '预览' }).click()
    const preview = page.getByTestId('feed-preview')
    await expect(preview).toBeVisible()
    await expect(preview).toContainText('E2E Feed')
    await preview.getByRole('button', { name: '确认创建' }).click()
    await expect(rowFor(page, testInfo.project.name, 'E2E Feed')).toBeVisible()

    // 抽屉新增 feed2
    await page.getByRole('button', { name: '添加订阅' }).click()
    await page.locator('input[name="url"]').fill(`${rssBaseUrl}/feed2.xml`)
    await page.locator('input[name="title"]').fill('E2E Feed 2')
    await page.getByRole('button', { name: '保存' }).click()
    const feed2Row = rowFor(page, testInfo.project.name, 'E2E Feed 2')
    await expect(feed2Row).toBeVisible()

    // 编辑标题
    await feed2Row.getByRole('button', { name: '编辑' }).click()
    await page.locator('input[name="title"]').fill('Renamed Feed')
    await page.getByRole('button', { name: '保存' }).click()
    const renamedRow = rowFor(page, testInfo.project.name, 'Renamed Feed')
    await expect(renamedRow).toBeVisible()

    // 启停 + 刷新
    await renamedRow.getByRole('switch').first().click()
    await expect(page.getByText('已更新启用状态', { exact: true }).first()).toBeVisible()
    await renamedRow.getByRole('button', { name: '刷新' }).click()
    await expect(page.getByText(/刷新完成：新增 \d+ 篇，跳过 \d+ 篇/).first()).toBeVisible()

    // 导出 OPML
    const exported = await page.request.get('/api/feeds/export')
    expect(exported.ok()).toBeTruthy()
    expect(exported.headers()['content-type']).toContain('application/xml')
    const exportXml = await exported.text()
    expect(exportXml).toContain('<opml version="2.0">')
    expect(exportXml).toContain(`${rssBaseUrl}/feed2.xml`)

    // 导入 OPML
    await page.getByRole('button', { name: '导入 OPML' }).click()
    const opml = `<?xml version="1.0"?><opml version="2.0"><head><title>Import</title></head><body><outline text="Imported"><outline text="Imported Feed" type="rss" xmlUrl="${rssBaseUrl}/feed3.xml" /></outline></body></opml>`
    await page.locator('input[type="file"]').setInputFiles({ name: 'import.opml', mimeType: 'text/xml', buffer: Buffer.from(opml) })
    await page.getByRole('button', { name: '开始导入' }).click()
    await expect(page.getByText(/导入完成：新增 1，跳过 0，失败 0/).first()).toBeVisible()
    await page.locator('.caomei-dialog__footer').getByRole('button', { name: '关闭' }).click()
    await expect(rowFor(page, testInfo.project.name, 'Imported Feed')).toBeVisible()

    // 删除（确认对话框）
    await rowFor(page, testInfo.project.name, 'Renamed Feed').getByRole('button', { name: '删除' }).click()
    const dialog = page.getByRole('alertdialog')
    await expect(dialog).toBeVisible()
    await dialog.getByRole('button', { name: '删除' }).click()
    await expect(rowFor(page, testInfo.project.name, 'Renamed Feed')).toHaveCount(0)
})

