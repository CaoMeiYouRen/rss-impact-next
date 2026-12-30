import { createServer, type Server } from 'node:http'
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { setup, $fetch, url } from '@nuxt/test-utils/e2e'

// ---------- 测试基础设施 ----------

interface ApiEnvelope<T = unknown> {
    code: number
    message: string
    data: T
    timestamp: string
}

interface FeedItem {
    id: string
    url: string
    title: string
    isEnabled: boolean
    isFullText: boolean
    categoryId?: string | null
    lastFetchedAt?: string | null
    category?: unknown
}

interface CategoryItem {
    id: string
    name: string
    description?: string | null
}

interface ArticleItem {
    id: string
    guid: string
    title?: string | null
    feedId?: string | null
    content?: string | null
    contentSnippet?: string | null
    fullTextStatus?: string
    fullTextSource?: string | null
    fullTextScore?: number | null
    isRead?: boolean
}

interface ProxyConfigItem {
    id: string
    name: string
    url: string
}

interface Paginated<T> {
    items: T[]
    total: number
    page: number
    limit: number
    totalPages: number
}

const DB_DIR = 'test/.tmp'
const DB_PATH = `${DB_DIR}/rss-api-e2e.db`

// 清理上一次测试的临时数据库（保证幂等）
if (existsSync(DB_PATH)) {
    rmSync(DB_PATH)
}
mkdirSync(DB_DIR, { recursive: true })

// 夹具：基础 RSS（含 content:encoded）
const basicRss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/">
  <channel>
    <title>测试订阅源</title>
    <link>http://127.0.0.1</link>
    <description>测试描述</description>
    <item>
      <title>第一篇文章</title>
      <link>http://127.0.0.1/posts/1</link>
      <guid>http://127.0.0.1/posts/1</guid>
      <pubDate>Fri, 15 Aug 2026 10:30:00 GMT</pubDate>
      <category>技术</category>
      <content:encoded><![CDATA[<p>第一篇文章正文 <b>加粗</b></p>]]></content:encoded>
    </item>
    <item>
      <title>第二篇文章</title>
      <link>http://127.0.0.1/posts/2</link>
      <guid>http://127.0.0.1/posts/2</guid>
      <pubDate>Fri, 15 Aug 2026 09:00:00 GMT</pubDate>
    </item>
  </channel>
</rss>`

// 夹具：独立 guid 的 RSS（避免跨源 guid 去重冲突）
const articleRss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/">
  <channel>
    <title>文章测试订阅源</title>
    <link>http://127.0.0.1</link>
    <description>文章测试描述</description>
    <item>
      <title>第一篇文章</title>
      <link>http://127.0.0.1/posts/3</link>
      <guid>http://127.0.0.1/posts/3</guid>
      <pubDate>Fri, 15 Aug 2026 10:30:00 GMT</pubDate>
      <content:encoded><![CDATA[<p>第一篇文章正文 <b>加粗</b></p>]]></content:encoded>
    </item>
    <item>
      <title>第二篇文章</title>
      <link>http://127.0.0.1/posts/4</link>
      <guid>http://127.0.0.1/posts/4</guid>
      <pubDate>Fri, 15 Aug 2026 09:00:00 GMT</pubDate>
    </item>
  </channel>
</rss>`

// 夹具：又一组独立 guid 的 RSS（用户隔离测试用，避免与既有 guid 去重冲突）
const isolationRss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>隔离测试订阅源</title>
    <link>http://127.0.0.1</link>
    <description>隔离测试描述</description>
    <item>
      <title>隔离文章</title>
      <link>http://127.0.0.1/posts/5</link>
      <guid>http://127.0.0.1/posts/5</guid>
      <pubDate>Fri, 15 Aug 2026 10:30:00 GMT</pubDate>
    </item>
  </channel>
</rss>`

// 夹具：带 XSS 载荷的 RSS（验证详情接口出口清洗）
const xssRss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/">
  <channel>
    <title>XSS 测试源</title>
    <link>http://127.0.0.1</link>
    <description>XSS 测试</description>
    <item>
      <title>带脚本的文章</title>
      <link>http://127.0.0.1/posts/xss</link>
      <guid>http://127.0.0.1/posts/xss</guid>
      <pubDate>Fri, 15 Aug 2026 08:00:00 GMT</pubDate>
      <content:encoded><![CDATA[<p>正常正文</p><script>alert(1)</script><img src="x" onerror="alert(2)"><a href="javascript:alert(3)">链接</a>]]></content:encoded>
    </item>
  </channel>
</rss>`

let rssServer: Server
let rssUrl: string
let articleRssUrl: string
let isolationRssUrl: string
let xssRssUrl: string

async function startRssServer(): Promise<void> {
    // 本地 RSS 服务器（供手动刷新与创建后自动抓取；按 pathname 匹配以兼容 query 参数）
    rssServer = createServer((req, res) => {
        const pathname = new URL(req.url ?? '', 'http://127.0.0.1').pathname
        if (pathname === '/feed.xml') {
            res.writeHead(200, { 'content-type': 'application/rss+xml' })
            res.end(basicRss)
            return
        }
        if (pathname === '/feed-a.xml') {
            res.writeHead(200, { 'content-type': 'application/rss+xml' })
            res.end(articleRss)
            return
        }
        if (pathname === '/feed-b.xml') {
            res.writeHead(200, { 'content-type': 'application/rss+xml' })
            res.end(isolationRss)
            return
        }
        if (pathname === '/xss.xml') {
            res.writeHead(200, { 'content-type': 'application/rss+xml' })
            res.end(xssRss)
            return
        }
        res.writeHead(404)
        res.end()
    })
    await new Promise<void>((resolve) => {
        rssServer.listen(0, '127.0.0.1', () => resolve())
    })
    const address = rssServer.address()
    const port = typeof address === 'object' && address ? address.port : 0
    rssUrl = `http://127.0.0.1:${port}/feed.xml`
    articleRssUrl = `http://127.0.0.1:${port}/feed-a.xml`
    xssRssUrl = `http://127.0.0.1:${port}/xss.xml`
    isolationRssUrl = `http://127.0.0.1:${port}/feed-b.xml`
}

async function initDatabaseAndLoginUsers(): Promise<{ cookie: string, user2Cookie: string }> {
    // 触发 TypeORM 初始化与迁移（认证表由迁移创建，需先于 better-auth 请求执行）
    await $fetch('/api/health/database', {
        headers: { authorization: 'Bearer e2e-health-check-secret' },
    })

    // 注册并登录用户 1
    await $fetch('/api/auth/sign-up/email', {
        method: 'POST',
        body: { name: '测试用户', email: 'user1@example.com', password: 'password123' },
    })
    const login1 = await fetch(url('/api/auth/sign-in/email'), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: 'user1@example.com', password: 'password123' }),
    })
    const cookie = login1.headers.get('set-cookie')?.split(';')[0] ?? ''

    // 注册并登录用户 2（用户隔离测试）
    await $fetch('/api/auth/sign-up/email', {
        method: 'POST',
        body: { name: '测试用户2', email: 'user2@example.com', password: 'password123' },
    })
    const login2 = await fetch(url('/api/auth/sign-in/email'), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: 'user2@example.com', password: 'password123' }),
    })
    const user2Cookie = login2.headers.get('set-cookie')?.split(';')[0] ?? ''

    return { cookie, user2Cookie }
}

async function cleanupRssServer(): Promise<void> {
    await new Promise<void>((resolve) => {
        rssServer?.close(() => resolve())
    })
    // 数据库文件被服务器进程持有（Windows 文件锁），删除失败可忽略
    try {
        if (existsSync(DB_PATH)) {
            rmSync(DB_PATH)
        }
    } catch {
        // ignore: 服务器进程仍持有句柄
    }
}

describe('RSS API（Feeds/Categories/Articles/ProxyConfigs）', async () => {
    await setup({
        server: true,
        setupTimeout: 600000,
        teardownTimeout: 120000,
        env: {
            DATABASE_TYPE: 'sqlite',
            DB_PATH,
            // 测试服务器以 production 构建运行：显式开启迁移建表 + 提供非默认密钥
            DB_MIGRATIONS_RUN: 'true',
            ALLOW_PRIVATE_FEED_URLS: 'true',
            ALLOW_PRIVATE_FEED_URLS_ALLOW_PRODUCTION: 'true',
            BETTER_AUTH_SECRET: 'rss-impact-next-e2e-test-secret-0123456789',
            BETTER_AUTH_URL: 'http://localhost:3000',
            HEALTH_CHECK_SECRET: 'e2e-health-check-secret',
        },
    })

    let cookie = ''
    let user2Cookie = ''

    const api = <T = unknown>(path: string, options: Record<string, unknown> = {}): Promise<ApiEnvelope<T>> =>
        $fetch<ApiEnvelope<T>>(path, {
            ...options,
            headers: {
                cookie,
                ...(options.headers as Record<string, string> | undefined),
            },
        })

    beforeAll(async () => {
        await startRssServer()
        const loginCookies = await initDatabaseAndLoginUsers()
        cookie = loginCookies.cookie
        user2Cookie = loginCookies.user2Cookie
    })

    afterAll(async () => {
        await cleanupRssServer()
    })

    // ---------- 认证 ----------

    describe('认证', () => {
        it('未认证请求返回 401', async () => {
            await expect($fetch('/api/feeds')).rejects.toMatchObject({ statusCode: 401 })
        })

        it('超长 id 参数返回 400', async () => {
            await expect(api(`/api/feeds/${'x'.repeat(300)}`)).rejects.toMatchObject({ statusCode: 400 })
        })
    })

    // ---------- Feeds ----------

    describe('Feeds API', () => {
        it('创建订阅源（含非法 URL 400 与 URL 唯一 409）', async () => {
            const created = await api<FeedItem>('/api/feeds', {
                method: 'POST',
                body: { url: rssUrl, title: '测试源' },
            })
            expect(created.code).toBe(200)
            expect(created.data.url).toBe(rssUrl)
            expect(created.data.title).toBe('测试源')
            expect(created.data.isEnabled).toBe(true)
            // 创建后自动抓取：lastFetchedAt 已更新
            expect(created.data.lastFetchedAt).toBeTruthy()

            await expect(api('/api/feeds', {
                method: 'POST',
                body: { url: 'not-a-url' },
            })).rejects.toMatchObject({ statusCode: 400 })

            await expect(api('/api/feeds', {
                method: 'POST',
                body: { url: rssUrl },
            })).rejects.toMatchObject({ statusCode: 409 })
        })

        it('列表分页与分类过滤', async () => {
            const category = await api<CategoryItem>('/api/categories', {
                method: 'POST',
                body: { name: '测试分类' },
            })
            await api<FeedItem>('/api/feeds', {
                method: 'POST',
                body: { url: `${rssUrl}?c=1`, title: '分类源', categoryId: category.data.id },
            })

            const list = await api<Paginated<FeedItem>>('/api/feeds?page=1&limit=10')
            expect(list.code).toBe(200)
            expect(list.data.total).toBeGreaterThanOrEqual(2)
            expect(list.data.items[0]).toHaveProperty('url')

            const filtered = await api<Paginated<FeedItem>>(`/api/feeds?categoryId=${category.data.id}`)
            expect(filtered.data.total).toBe(1)
            expect(filtered.data.items[0]?.categoryId).toBe(category.data.id)
        })

        it('详情 / 更新 / 删除', async () => {
            const created = await api<FeedItem>('/api/feeds', {
                method: 'POST',
                body: { url: `${rssUrl}?d=1`, title: '待更新源' },
            })
            const id = created.data.id

            const detail = await api<FeedItem>(`/api/feeds/${id}`)
            expect(detail.data.id).toBe(id)
            expect(detail.data.category).toBeNull()

            const updated = await api<FeedItem>(`/api/feeds/${id}`, {
                method: 'PUT',
                body: { title: '更新后的标题', isFullText: true },
            })
            expect(updated.data.title).toBe('更新后的标题')
            expect(updated.data.isFullText).toBe(true)

            await api(`/api/feeds/${id}`, { method: 'DELETE' })
            await expect(api(`/api/feeds/${id}`)).rejects.toMatchObject({ statusCode: 404 })
        })

        it('手动刷新返回新增/跳过统计', async () => {
            const created = await api<FeedItem>('/api/feeds', {
                method: 'POST',
                body: { url: `${rssUrl}?r=1`, title: '刷新源' },
            })
            const refresh = await api<{ newArticleCount: number, skippedCount: number }>(
                `/api/feeds/${created.data.id}/refresh`,
                { method: 'POST' },
            )
            expect(refresh.code).toBe(200)
            expect(refresh.data.newArticleCount).toBe(0) // 已抓取过，全部跳过
            expect(refresh.data.skippedCount).toBe(2)
        })

        it('手动刷新不存在的订阅源返回 404', async () => {
            await expect(api('/api/feeds/no-such-id/refresh', { method: 'POST' }))
                .rejects.toMatchObject({ statusCode: 404 })
        })
    })

    // ---------- Categories ----------

    describe('Categories API', () => {
        it('CRUD 主链路与同名 409', async () => {
            const created = await api<CategoryItem>('/api/categories', {
                method: 'POST',
                body: { name: '分类A', description: '描述' },
            })
            expect(created.code).toBe(200)
            expect(created.data.name).toBe('分类A')

            await expect(api('/api/categories', {
                method: 'POST',
                body: { name: '分类A' },
            })).rejects.toMatchObject({ statusCode: 409 })

            const updated = await api<CategoryItem>(`/api/categories/${created.data.id}`, {
                method: 'PUT',
                body: { name: '分类A2' },
            })
            expect(updated.data.name).toBe('分类A2')

            const list = await api<CategoryItem[]>('/api/categories')
            expect(list.data.length).toBeGreaterThanOrEqual(1)

            await api(`/api/categories/${created.data.id}`, { method: 'DELETE' })
        })

        it('空名称返回 400', async () => {
            await expect(api('/api/categories', {
                method: 'POST',
                body: { name: '   ' },
            })).rejects.toMatchObject({ statusCode: 400 })
        })
    })

    // ---------- Articles ----------

    describe('Articles API', () => {
        let feedId = ''
        let article1Id = ''
        let article2Id = ''

        // 嵌套 beforeAll 拿不到 @nuxt/test-utils context，准备逻辑放首个测试内
        it('准备数据：创建订阅源并抓取文章', async () => {
            const created = await api<FeedItem>('/api/feeds', {
                method: 'POST',
                body: { url: articleRssUrl, title: '文章测试源' },
            })
            feedId = created.data.id
            const list = await api<Paginated<ArticleItem>>(`/api/articles?feedId=${feedId}&limit=10`)
            const articles = list.data.items
            article1Id = articles.find((a) => a.title === '第一篇文章')?.id ?? ''
            article2Id = articles.find((a) => a.title === '第二篇文章')?.id ?? ''
            expect(article1Id).toBeTruthy()
            expect(article2Id).toBeTruthy()
        })

        it('列表分页与过滤（feedId / isRead / keyword）', async () => {
            const byFeed = await api<Paginated<ArticleItem>>(`/api/articles?feedId=${feedId}`)
            expect(byFeed.data.total).toBe(2)

            const unread = await api<Paginated<ArticleItem>>('/api/articles?isRead=false')
            expect(unread.data.total).toBeGreaterThanOrEqual(2)

            const keyword = await api<Paginated<ArticleItem>>('/api/articles?keyword=第一')
            expect(keyword.data.total).toBeGreaterThanOrEqual(1)
            expect(keyword.data.items[0]?.title).toContain('第一')
        })

        it('列表不返回 content 大字段，详情返回并清洗 XSS', async () => {
            const list = await api<Paginated<ArticleItem>>(`/api/articles?feedId=${feedId}`)
            expect(list.data.items[0]).not.toHaveProperty('content')
            expect(list.data.items[0]?.fullTextStatus).toBe('skipped')

            // 带 XSS 载荷的源
            const xssFeed = await api<FeedItem>('/api/feeds', {
                method: 'POST',
                body: { url: xssRssUrl, title: 'XSS 源' },
            })
            const xssList = await api<Paginated<ArticleItem>>(`/api/articles?feedId=${xssFeed.data.id}`)
            const xssArticleId = xssList.data.items[0]?.id ?? ''

            const detail = await api<ArticleItem>(`/api/articles/${xssArticleId}`)
            expect(detail.data.content).toContain('正常正文')
            expect(detail.data.content).not.toContain('<script')
            expect(detail.data.content).not.toContain('onerror')
            expect(detail.data.content).not.toContain('javascript:')
        })

        it('标记已读/未读与批量已读', async () => {
            const read = await api<{ id: string, isRead: boolean }>(`/api/articles/${article1Id}/read`, {
                method: 'PUT',
                body: { isRead: true },
            })
            expect(read.data.isRead).toBe(true)

            const unread = await api<{ id: string, isRead: boolean }>(`/api/articles/${article1Id}/read`, {
                method: 'PUT',
                body: { isRead: false },
            })
            expect(unread.data.isRead).toBe(false)

            const batch = await api<{ updatedCount: number }>('/api/articles/read', {
                method: 'PUT',
                body: { ids: [article1Id, article2Id], isRead: true },
            })
            expect(batch.data.updatedCount).toBe(2)

            const readFilter = await api<Paginated<ArticleItem>>(`/api/articles?isRead=true&feedId=${feedId}`)
            expect(readFilter.data.total).toBe(2)
        })

        it('批量已读空数组返回 400', async () => {
            await expect(api('/api/articles/read', {
                method: 'PUT',
                body: { ids: [] },
            })).rejects.toMatchObject({ statusCode: 400 })
        })

        it('删除文章', async () => {
            await api(`/api/articles/${article2Id}`, { method: 'DELETE' })
            await expect(api(`/api/articles/${article2Id}`)).rejects.toMatchObject({ statusCode: 404 })
        })
    })

    // ---------- ProxyConfigs ----------

    describe('安全边界（请求体/Origin/健康检查）', () => {
        it('超大请求体返回 413，跨站 Origin 写请求返回 403', async () => {
            await expect(api('/api/categories', {
                method: 'POST',
                body: { name: '超大请求', description: 'a'.repeat(300000) },
            })).rejects.toMatchObject({ statusCode: 413 })

            await expect(api('/api/categories', {
                method: 'POST',
                body: { name: '跨站请求' },
                headers: { origin: 'https://evil.example' },
            })).rejects.toMatchObject({ statusCode: 403 })
        })

        it('健康检查不暴露版本/数据库类型，错误 token 返回 401', async () => {
            const health = await $fetch<ApiEnvelope<Record<string, unknown>>>('/api/health')
            expect(health.data.status).toBe('ok')
            expect(health.data).not.toHaveProperty('version')
            expect(health.data).not.toHaveProperty('uptime')

            await expect($fetch('/api/health/database', {
                headers: { authorization: 'Bearer wrong-token' },
            })).rejects.toMatchObject({ statusCode: 401 })
            const databaseHealth = await $fetch<ApiEnvelope<Record<string, unknown>>>('/api/health/database', {
                headers: { authorization: 'Bearer e2e-health-check-secret' },
            })
            expect(databaseHealth.data).not.toHaveProperty('databaseType')
        })
    })

    describe('ProxyConfigs API', () => {
        it('CRUD 主链路（http/socks 协议合法）', async () => {
            const created = await api<ProxyConfigItem>('/api/proxy-configs', {
                method: 'POST',
                body: { name: '主代理', url: 'http://127.0.0.1:7890' },
            })
            expect(created.code).toBe(200)
            expect(created.data.url).toBe('http://127.0.0.1:7890')

            const socks = await api<ProxyConfigItem>('/api/proxy-configs', {
                method: 'POST',
                body: { name: 'socks 代理', url: 'socks5://127.0.0.1:1080' },
            })
            expect(socks.code).toBe(200)

            const updated = await api<ProxyConfigItem>(`/api/proxy-configs/${created.data.id}`, {
                method: 'PUT',
                body: { name: '主代理2' },
            })
            expect(updated.data.name).toBe('主代理2')

            const detail = await api<ProxyConfigItem>(`/api/proxy-configs/${created.data.id}`)
            expect(detail.data.id).toBe(created.data.id)

            const list = await api<ProxyConfigItem[]>('/api/proxy-configs')
            expect(list.data.length).toBeGreaterThanOrEqual(2)

            await api(`/api/proxy-configs/${socks.data.id}`, { method: 'DELETE' })
            await api(`/api/proxy-configs/${created.data.id}`, { method: 'DELETE' })
        })

        it('非法协议/凭据/畸形代理 URL 返回 400，同名返回 409', async () => {
            await expect(api('/api/proxy-configs', {
                method: 'POST',
                body: { name: '非法代理', url: 'ftp://127.0.0.1:21' },
            })).rejects.toMatchObject({ statusCode: 400 })
            await expect(api('/api/proxy-configs', {
                method: 'POST',
                body: { name: '凭据代理', url: 'http://user:pass@127.0.0.1:7890' },
            })).rejects.toMatchObject({ statusCode: 400 })
            await expect(api('/api/proxy-configs', {
                method: 'POST',
                body: { name: '畸形代理', url: 'http://' },
            })).rejects.toMatchObject({ statusCode: 400 })

            const created = await api<ProxyConfigItem>('/api/proxy-configs', {
                method: 'POST',
                body: { name: '重名代理', url: 'socks://127.0.0.1:1080' },
            })
            await expect(api('/api/proxy-configs', {
                method: 'POST',
                body: { name: '重名代理', url: 'http://127.0.0.1:8080' },
            })).rejects.toMatchObject({ statusCode: 409 })
            await api(`/api/proxy-configs/${created.data.id}`, { method: 'DELETE' })
        })
    })

    // ---------- 页面 SSR 渲染（V 阶段代码级验证：暗色模式与响应式依赖 CSS 变量/媒体查询） ----------

    describe('页面渲染', () => {
        it('未登录访问受保护页面会跳转登录页并携带 redirect', async () => {
            const response = await fetch(url('/feeds'), { redirect: 'manual' })
            expect(response.status).toBe(302)
            expect(response.headers.get('location')).toContain('/login?redirect=/feeds')
        })

        it('/login 页面 SSR 渲染登录表单且带主题初始化脚本', async () => {
            const html = await $fetch<string>('/login')
            expect(html).toContain('登录')
            expect(html).toContain('ri-theme-init')
            expect(html).toContain('lang="zh-CN"')
            // 首帧主题脚本位于样式/入口资源之前，避免 FOUC 与 hydration 前闪烁
            const themeScriptIndex = html.indexOf('ri-theme-init')
            const entryAssetIndex = html.indexOf('_nuxt/entry')
            expect(themeScriptIndex).toBeGreaterThan(-1)
            expect(entryAssetIndex).toBeGreaterThan(-1)
            expect(themeScriptIndex).toBeLessThan(entryAssetIndex)
        })

        it('/en-US/login 页面 SSR 使用英文与 lang="en-US"', async () => {
            const html = await $fetch<string>('/en-US/login')
            expect(html).toContain('Sign in')
            expect(html).toContain('lang="en-US"')
        })

        it('/feeds 页面 SSR 渲染出订阅管理骨架', async () => {
            const html = await $fetch<string>('/feeds', { headers: { cookie } })
            expect(html).toContain('订阅管理')
            expect(html).toContain('添加订阅')
        })

        it('/categories 页面 SSR 渲染出分类管理骨架', async () => {
            const html = await $fetch<string>('/categories', { headers: { cookie } })
            expect(html).toContain('分类管理')
            expect(html).toContain('新建分类')
        })

        it('/articles 页面 SSR 渲染出文章列表骨架', async () => {
            const html = await $fetch<string>('/articles', { headers: { cookie } })
            expect(html).toContain('文章列表')
            expect(html).toContain('标记已读')
        })

        it('caomei-ui 暗色主题覆盖与移动端媒体查询已声明（代码级证据）', () => {
            const css = readFileSync(new URL('../../assets/css/main.css', import.meta.url), 'utf-8')
            expect(css).toContain('--caomei-color-primary')
            expect(css).toMatch(/\.dark\s*\{[\s\S]*--caomei-color-primary/)
            expect(css).toMatch(/@media \(width <= 640px\)/)
        })
    })

    // ---------- 用户隔离 ----------

    describe('用户隔离', () => {
        it('用户 2 无法访问用户 1 的资源', async () => {
            const created = await api<FeedItem>('/api/feeds', {
                method: 'POST',
                body: { url: `${rssUrl}?u=1`, title: '用户1的源' },
            })

            const list2 = await $fetch<ApiEnvelope<Paginated<FeedItem>>>('/api/feeds', { headers: { cookie: user2Cookie } })
            expect(list2.data.items.find((f) => f.id === created.data.id)).toBeUndefined()

            await expect($fetch(`/api/feeds/${created.data.id}`, { headers: { cookie: user2Cookie } }))
                .rejects.toMatchObject({ statusCode: 404 })
            await expect($fetch(`/api/feeds/${created.data.id}`, { method: 'DELETE', headers: { cookie: user2Cookie } }))
                .rejects.toMatchObject({ statusCode: 404 })
            await expect($fetch(`/api/feeds/${created.data.id}/refresh`, { method: 'POST', headers: { cookie: user2Cookie } }))
                .rejects.toMatchObject({ statusCode: 404 })
        })

        it('用户 2 无法访问用户 1 的文章（列表/详情/已读/删除）', async () => {
            const created = await api<FeedItem>('/api/feeds', {
                method: 'POST',
                body: { url: isolationRssUrl, title: '用户1的文章源' },
            })
            const list = await api<Paginated<ArticleItem>>(`/api/articles?feedId=${created.data.id}`)
            const articleId = list.data.items[0]?.id ?? ''
            expect(articleId).toBeTruthy()

            const list2 = await $fetch<ApiEnvelope<Paginated<ArticleItem>>>(
                `/api/articles?feedId=${created.data.id}`,
                { headers: { cookie: user2Cookie } },
            )
            expect(list2.data.total).toBe(0)

            await expect($fetch(`/api/articles/${articleId}`, { headers: { cookie: user2Cookie } }))
                .rejects.toMatchObject({ statusCode: 404 })
            await expect($fetch(`/api/articles/${articleId}/read`, {
                method: 'PUT',
                body: { isRead: true },
                headers: { cookie: user2Cookie },
            })).rejects.toMatchObject({ statusCode: 404 })
            await expect($fetch(`/api/articles/${articleId}`, { method: 'DELETE', headers: { cookie: user2Cookie } }))
                .rejects.toMatchObject({ statusCode: 404 })
        })

        it('用户 2 无法访问用户 1 的分类与代理配置', async () => {
            const category = await api<CategoryItem>('/api/categories', {
                method: 'POST',
                body: { name: '用户1的分类' },
            })
            const proxy = await api<ProxyConfigItem>('/api/proxy-configs', {
                method: 'POST',
                body: { name: '用户1的代理', url: 'http://127.0.0.1:7890' },
            })

            const categories2 = await $fetch<ApiEnvelope<CategoryItem[]>>('/api/categories', { headers: { cookie: user2Cookie } })
            expect(categories2.data.find((c) => c.id === category.data.id)).toBeUndefined()

            const proxies2 = await $fetch<ApiEnvelope<ProxyConfigItem[]>>('/api/proxy-configs', { headers: { cookie: user2Cookie } })
            expect(proxies2.data.find((p) => p.id === proxy.data.id)).toBeUndefined()

            await expect($fetch(`/api/categories/${category.data.id}`, { headers: { cookie: user2Cookie } }))
                .rejects.toMatchObject({ statusCode: 404 })
            await expect($fetch(`/api/proxy-configs/${proxy.data.id}`, { headers: { cookie: user2Cookie } }))
                .rejects.toMatchObject({ statusCode: 404 })
        })

        it('跨用户引用被拒绝：用户 2 不能将用户 1 的分类/代理配置挂到订阅源', async () => {
            const category = await api<CategoryItem>('/api/categories', {
                method: 'POST',
                body: { name: '用户1的私有分类' },
            })
            const proxy = await api<ProxyConfigItem>('/api/proxy-configs', {
                method: 'POST',
                body: { name: '用户1的私有代理', url: 'socks5://127.0.0.1:1080' },
            })

            // 用户 2 创建订阅源引用用户 1 的资源 → 400
            await expect($fetch('/api/feeds', {
                method: 'POST',
                body: { url: `${rssUrl}?u=3`, title: '越权源', categoryId: category.data.id },
                headers: { cookie: user2Cookie },
            })).rejects.toMatchObject({ statusCode: 400 })
            await expect($fetch('/api/feeds', {
                method: 'POST',
                body: { url: `${rssUrl}?u=4`, title: '越权源2', proxyConfigId: proxy.data.id },
                headers: { cookie: user2Cookie },
            })).rejects.toMatchObject({ statusCode: 400 })

            // 用户 2 更新自己的订阅源指向用户 1 的资源 → 400
            const ownFeed = await $fetch<ApiEnvelope<FeedItem>>('/api/feeds', {
                method: 'POST',
                body: { url: `${rssUrl}?u=5`, title: '用户2的源' },
                headers: { cookie: user2Cookie },
            })
            await expect($fetch(`/api/feeds/${ownFeed.data.id}`, {
                method: 'PUT',
                body: { proxyConfigId: proxy.data.id },
                headers: { cookie: user2Cookie },
            })).rejects.toMatchObject({ statusCode: 400 })
        })

        describe('订阅预览与 OPML 导入导出', () => {
            it('preview 需要认证、限制 http/https、拒绝内网地址并校验代理归属', async () => {
                await expect($fetch('/api/feeds/preview', { method: 'POST', body: { url: rssUrl } }))
                    .rejects.toMatchObject({ statusCode: 401 })
                const preview = await api<{ title: string, itemCount: number }>('/api/feeds/preview', {
                    method: 'POST',
                    body: { url: `${rssUrl}?preview=1` },
                })
                expect(preview.data.title).toBeTruthy()
                expect(preview.data.itemCount).toBeGreaterThan(0)

                for (const badUrl of ['ftp://example.com/feed', 'file:///etc/passwd']) {
                    await expect(api('/api/feeds/preview', { method: 'POST', body: { url: badUrl } }))
                        .rejects.toMatchObject({ statusCode: 400 })
                }

                const proxy2 = await $fetch<ApiEnvelope<ProxyConfigItem>>('/api/proxy-configs', {
                    method: 'POST',
                    body: { name: '用户2预览代理', url: 'http://127.0.0.1:1080' },
                    headers: { cookie: user2Cookie },
                })
                await expect(api('/api/feeds/preview', {
                    method: 'POST',
                    body: { url: `${rssUrl}?preview=2`, proxyConfigId: proxy2.data.id },
                })).rejects.toMatchObject({ statusCode: 400 })
            })

            it('OPML 导入：认证、重复跳过、非法 URL/XML/数量限制与用户隔离；导出按用户隔离', async () => {
                await expect($fetch('/api/feeds/import', { method: 'POST', body: { content: '<opml/>' } }))
                    .rejects.toMatchObject({ statusCode: 401 })
                await expect($fetch('/api/feeds/export')).rejects.toMatchObject({ statusCode: 401 })

                const dupUrl = `${rssUrl}?opml-dup=1`
                const newUrl = `${rssUrl}?opml-new=1`
                await api('/api/feeds', { method: 'POST', body: { url: dupUrl, title: '已有订阅', isEnabled: false } })

                const opml = `<?xml version="1.0"?><opml version="2.0"><head><title>Import</title></head><body><outline text="Batch"><outline text="重复" type="rss" xmlUrl="${dupUrl}" /><outline text="新增" type="rss" xmlUrl="${newUrl}" /><outline text="非法" type="rss" xmlUrl="ftp://bad.example.com/feed" /></outline></body></opml>`
                const result = await api<{ imported: number, skipped: number, failed: number }>('/api/feeds/import', {
                    method: 'POST',
                    body: { content: opml },
                })
                expect(result.data).toMatchObject({ imported: 1, skipped: 1, failed: 1 })

                const exported1 = await $fetch<string>('/api/feeds/export', { headers: { cookie } })
                expect(exported1).toContain('<opml version="2.0">')
                expect(exported1).toContain(newUrl)
                const exported2 = await $fetch<string>('/api/feeds/export', { headers: { cookie: user2Cookie } })
                expect(exported2).not.toContain(newUrl)
                const user2Feeds = await $fetch<ApiEnvelope<Paginated<FeedItem>>>('/api/feeds?page=1&limit=100', { headers: { cookie: user2Cookie } })
                expect(user2Feeds.data.items.find((item) => item.url === newUrl)).toBeUndefined()

                const longUrl = `https://example.com/${'a'.repeat(2100)}`
                const longResult = await api<{ imported: number, failed: number }>('/api/feeds/import', {
                    method: 'POST',
                    body: { content: `<opml version="2.0"><body><outline text="long" type="rss" xmlUrl="${longUrl}" /></body></opml>` },
                })
                expect(longResult.data).toMatchObject({ imported: 0, failed: 1 })

                await expect(api('/api/feeds/import', { method: 'POST', body: { content: '<not-valid' } }))
                    .rejects.toMatchObject({ statusCode: 400 })
                const outlines = Array.from({ length: 2001 }, (_, i) => `<outline text="f${i}" type="rss" xmlUrl="https://example.com/${i}.xml" />`).join('')
                await expect(api('/api/feeds/import', { method: 'POST', body: { content: `<opml version="2.0"><body>${outlines}</body></opml>` } }))
                    .rejects.toMatchObject({ statusCode: 400 })
            })
        })
    })
})
