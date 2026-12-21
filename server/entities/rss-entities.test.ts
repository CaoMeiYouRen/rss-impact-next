import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { DataSource } from 'typeorm'
import { SnakeCaseNamingStrategy } from '../database/naming-strategy'
import { Category } from './category.entity'
import { Feed } from './feed.entity'
import { Article } from './article.entity'
import { ProxyConfig } from './proxy-config.entity'
import { Hook } from './hook.entity'
import { HookLog } from './hook-log.entity'
import { CustomQuery } from './custom-query.entity'
import { Resource } from './resource.entity'
import { DailyCount } from './daily-count.entity'

describe('RSS 实体（Category/Feed/Article/ProxyConfig）', () => {
    let ds: DataSource

    beforeAll(async () => {
        ds = new DataSource({
            type: 'better-sqlite3',
            database: ':memory:',
            namingStrategy: new SnakeCaseNamingStrategy(),
            synchronize: true,
            entities: [Category, Feed, Article, ProxyConfig, Hook, HookLog, CustomQuery, Resource, DailyCount],
        })
        await ds.initialize()
    })

    afterAll(async () => {
        await ds?.destroy()
    })

    describe('Category', () => {
        it('创建时自动生成雪花 ID，支持 CRUD', async () => {
            const repo = ds.getRepository(Category)
            const category = repo.create({
                userId: 'user-1',
                name: '技术',
                description: '技术文章',
            })
            await repo.save(category)

            expect(category.id).toBeTruthy()
            expect(category.id.length).toBeGreaterThan(0)
            expect(category.createdAt).toBeInstanceOf(Date)
            expect(category.updatedAt).toBeInstanceOf(Date)

            const found = await repo.findOneBy({ id: category.id })
            expect(found?.name).toBe('技术')
            expect(found?.description).toBe('技术文章')

            found!.name = '科技'
            await repo.save(found!)
            expect((await repo.findOneBy({ id: category.id }))?.name).toBe('科技')

            await repo.delete(category.id)
            expect(await repo.findOneBy({ id: category.id })).toBeNull()
        })
    })

    describe('Feed', () => {
        it('默认值（cron/isEnabled/maxRetries）与 CRUD', async () => {
            const repo = ds.getRepository(Feed)
            const feed = repo.create({
                userId: 'user-1',
                url: 'https://example.com/rss.xml',
                title: '示例订阅源',
            })
            await repo.save(feed)

            expect(feed.id).toBeTruthy()
            expect(feed.cron).toBe('EVERY_10_MINUTES')
            expect(feed.isEnabled).toBe(true)
            expect(feed.maxRetries).toBe(0)
            expect(feed.isFullText).toBe(false)

            const found = await repo.findOneBy({ id: feed.id })
            expect(found?.url).toBe('https://example.com/rss.xml')
            expect(found?.title).toBe('示例订阅源')
        })

        it('支持采集状态字段写入', async () => {
            const repo = ds.getRepository(Feed)
            const feed = repo.create({
                userId: 'user-1',
                url: 'https://example.com/status.xml',
                title: '状态测试',
                lastFetchedAt: new Date('2026-08-15T08:00:00.000Z'),
                lastErrorAt: new Date('2026-08-15T07:00:00.000Z'),
                lastErrorMessage: '连接超时',
            })
            await repo.save(feed)

            const found = await repo.findOneBy({ id: feed.id })
            expect(found?.lastFetchedAt?.toISOString()).toBe('2026-08-15T08:00:00.000Z')
            expect(found?.lastErrorMessage).toBe('连接超时')
        })
    })

    describe('Article', () => {
        it('json 数组（categories）与日期（pubDate）往返、isRead 默认 false', async () => {
            const repo = ds.getRepository(Article)
            const article = repo.create({
                userId: 'user-1',
                guid: 'tag:example.com,2026:article-1',
                title: '示例文章',
                categories: ['技术', 'AI'],
                pubDate: new Date('2026-08-15T10:30:00.000Z'),
                enclosureLength: 102400,
            })
            await repo.save(article)

            expect(article.isRead).toBe(false)

            const found = await repo.findOneBy({ id: article.id })
            expect(found?.guid).toBe('tag:example.com,2026:article-1')
            expect(found?.categories).toEqual(['技术', 'AI'])
            expect(found?.pubDate?.toISOString()).toBe('2026-08-15T10:30:00.000Z')
            expect(found?.enclosureLength).toBe(102400)
        })

        it('存在 GUID 与 feed_id+pub_date 复合索引', async () => {
            const rows = await ds.query<{ name: string }[]>('PRAGMA index_list("article")')
            const names = rows.map((row) => row.name)
            expect(names).toContain('idx_article_guid')
            expect(names).toContain('idx_article_feed_pubdate')
            expect(names).toContain('idx_article_user_id')
        })
    })

    describe('ProxyConfig', () => {
        it('CRUD', async () => {
            const repo = ds.getRepository(ProxyConfig)
            const proxy = repo.create({
                userId: 'user-1',
                name: '主代理',
                url: 'http://127.0.0.1:7890',
            })
            await repo.save(proxy)

            const found = await repo.findOneBy({ id: proxy.id })
            expect(found?.url).toBe('http://127.0.0.1:7890')

            await repo.delete(proxy.id)
            expect(await repo.findOneBy({ id: proxy.id })).toBeNull()
        })
    })

    describe('关系与级联', () => {
        it('删除 Feed 时级联删除其 Article', async () => {
            const feedRepo = ds.getRepository(Feed)
            const articleRepo = ds.getRepository(Article)

            const feed = await feedRepo.save(feedRepo.create({
                userId: 'user-1',
                url: 'https://example.com/cascade.xml',
                title: '级联测试',
            }))
            const article = await articleRepo.save(articleRepo.create({
                userId: 'user-1',
                feedId: feed.id,
                guid: 'tag:example.com,2026:cascade-1',
            }))

            expect(article.feedId).toBe(feed.id)

            await feedRepo.delete(feed.id)
            expect(await articleRepo.findOneBy({ id: article.id })).toBeNull()
        })

        it('删除 Category 时 Feed.categoryId 置为 NULL（SET NULL）', async () => {
            const categoryRepo = ds.getRepository(Category)
            const feedRepo = ds.getRepository(Feed)

            const category = await categoryRepo.save(categoryRepo.create({
                userId: 'user-1',
                name: '待删除分类',
            }))
            const feed = await feedRepo.save(feedRepo.create({
                userId: 'user-1',
                url: 'https://example.com/set-null.xml',
                title: 'SET NULL 测试',
                categoryId: category.id,
            }))

            expect(feed.categoryId).toBe(category.id)

            await categoryRepo.delete(category.id)
            const found = await feedRepo.findOneBy({ id: feed.id })
            expect(found?.categoryId).toBeNull()
        })

        it('删除 ProxyConfig 时 Feed.proxyConfigId 置为 NULL（SET NULL）', async () => {
            const proxyRepo = ds.getRepository(ProxyConfig)
            const feedRepo = ds.getRepository(Feed)

            const proxy = await proxyRepo.save(proxyRepo.create({
                userId: 'user-1',
                name: '待删除代理',
                url: 'socks5://127.0.0.1:1080',
            }))
            const feed = await feedRepo.save(feedRepo.create({
                userId: 'user-1',
                url: 'https://example.com/proxy-null.xml',
                title: '代理 SET NULL 测试',
                proxyConfigId: proxy.id,
            }))

            expect(feed.proxyConfigId).toBe(proxy.id)

            await proxyRepo.delete(proxy.id)
            const found = await feedRepo.findOneBy({ id: feed.id })
            expect(found?.proxyConfigId).toBeNull()
        })

        it('Feed 可通过 relations 加载关联（category）', async () => {
            const categoryRepo = ds.getRepository(Category)
            const feedRepo = ds.getRepository(Feed)

            const category = await categoryRepo.save(categoryRepo.create({
                userId: 'user-1',
                name: '关联分类',
            }))
            const feed = await feedRepo.save(feedRepo.create({
                userId: 'user-1',
                url: 'https://example.com/relation.xml',
                title: '关联测试',
                categoryId: category.id,
            }))

            const found = await feedRepo.findOne({
                where: { id: feed.id },
                relations: { category: true },
            })
            expect(found?.category?.name).toBe('关联分类')
        })
    })
})
