import { expect, test } from '@playwright/test'

test('旧版 UI 路由 301 重定向并保留 locale 与查询串', async ({ request }) => {
    const cases: { from: string, to: string }[] = [
        { from: '/feed?foo=1', to: '/feeds?foo=1' },
        { from: '/category', to: '/categories' },
        { from: '/article', to: '/articles' },
        { from: '/hook', to: '/hooks' },
        { from: '/webhook-log?page=2', to: '/hook-logs?page=2' },
        { from: '/custom-query', to: '/custom-queries' },
        { from: '/proxy-config', to: '/proxy-configs' },
        { from: '/resource', to: '/resources' },
        { from: '/admin/user', to: '/admin/users' },
        { from: '/en-US/feed', to: '/en-US/feeds' },
        { from: '/en-US/webhook-log?page=3', to: '/en-US/hook-logs?page=3' },
    ]
    for (const item of cases) {
        const response = await request.get(item.from, { maxRedirects: 0 })
        expect(response.status(), item.from).toBe(301)
        expect(response.headers().location, item.from).toBe(item.to)
    }

    const api = await request.get('/api/feeds', { maxRedirects: 0 })
    expect(api.status()).toBe(401)
    const newRoute = await request.get('/feeds', { maxRedirects: 0 })
    expect(newRoute.status()).not.toBe(301)
})
