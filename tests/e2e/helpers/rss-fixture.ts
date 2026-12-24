import { createServer, type Server } from 'node:http'
import { expect, type Page } from '@playwright/test'
import { E2E_BASE_URL, E2E_PASSWORD, promoteToAdmin, uniqueEmail } from './e2e-env'

export let rssServer: Server
export let rssBaseUrl = ''

export function feedXml(title: string, articleTitle: string, body: string): string {
    const slug = encodeURIComponent(title.toLowerCase().replace(/[^a-z0-9]+/g, '-'))
    return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
  <title>${title}</title><link>http://example.com/</link><description>E2E feed</description>
  <item><title>${articleTitle}</title><link>http://example.com/${slug}/1</link><guid>${title}-1</guid><description>${body}</description></item>
</channel></rss>`
}

export async function startRssFixture(): Promise<void> {
    rssServer = createServer((req, res) => {
        const path = new URL(req.url ?? '/', 'http://127.0.0.1').pathname
        res.writeHead(200, { 'content-type': 'application/rss+xml; charset=utf-8' })
        if (path === '/feed2.xml') {
            res.end(feedXml('E2E Feed 2', 'Article Two', '<p>Second body</p>'))
            return
        }
        if (path === '/feed3.xml') {
            res.end(feedXml('Imported Feed', 'Article Three', '<p>Third body</p>'))
            return
        }
        res.end(feedXml('E2E Feed', 'Article One', '<p>First body <strong>bold</strong></p>'))
    })
    await new Promise<void>((resolve) => rssServer.listen(0, '127.0.0.1', () => resolve()))
    const address = rssServer.address()
    const port = typeof address === 'object' && address ? address.port : 0
    rssBaseUrl = `http://127.0.0.1:${port}`
}

export async function stopRssFixture(): Promise<void> {
    await new Promise<void>((resolve) => rssServer.close(() => resolve()))
}

export async function loginUser(page: Page): Promise<string> {
    const email = uniqueEmail('features')
    const response = await fetch(`${E2E_BASE_URL}/api/auth/sign-up/email`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: E2E_BASE_URL },
        body: JSON.stringify({ name: '功能测试', email, password: E2E_PASSWORD }),
    })
    if (!response.ok) {
        throw new Error(`注册失败: ${response.status} ${await response.text()}`)
    }
    const signIn = await page.request.post('/api/auth/sign-in/email', {
        headers: { origin: E2E_BASE_URL },
        data: { email, password: E2E_PASSWORD },
    })
    expect(signIn.ok()).toBeTruthy()
    return email
}

/** 注册并提升为管理员后登录（仅用于隔离的 E2E 测试数据库） */
export async function loginAdmin(page: Page): Promise<string> {
    const email = uniqueEmail('admin')
    const response = await fetch(`${E2E_BASE_URL}/api/auth/sign-up/email`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: E2E_BASE_URL },
        body: JSON.stringify({ name: '管理测试', email, password: E2E_PASSWORD }),
    })
    if (!response.ok) {
        throw new Error(`注册管理员失败: ${response.status} ${await response.text()}`)
    }
    promoteToAdmin(email, true)
    const signIn = await page.request.post('/api/auth/sign-in/email', {
        headers: { origin: E2E_BASE_URL },
        data: { email, password: E2E_PASSWORD },
    })
    expect(signIn.ok()).toBeTruthy()
    return email
}

export function rowFor(page: Page, projectName: string, text: string) {
    return projectName === 'mobile-390'
        ? page.locator('.feed-card, .card, .article-card').filter({ hasText: text }).first()
        : page.getByRole('row').filter({ hasText: text }).first()
}
