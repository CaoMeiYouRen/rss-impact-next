import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DataSource } from 'typeorm'
import { Article } from './article.entity'
import { Category } from './category.entity'
import { CustomQuery } from './custom-query.entity'
import { DailyCount } from './daily-count.entity'
import { Feed } from './feed.entity'
import { Hook } from './hook.entity'
import { HookLog } from './hook-log.entity'
import { ProxyConfig } from './proxy-config.entity'
import { Resource } from './resource.entity'
import { SnakeCaseNamingStrategy } from '@/server/database/naming-strategy'

const ENTITIES = [Category, Feed, Article, ProxyConfig, Hook, HookLog, CustomQuery, Resource, DailyCount]

async function getIndexNames(ds: DataSource, table: string): Promise<string[]> {
    const rows = await ds.query<{ name: string }[]>(`PRAGMA index_list("${table}")`)
    return rows.map((row) => row.name)
}

async function getTableNames(ds: DataSource): Promise<string[]> {
    const rows = await ds.query<{ name: string }[]>(
        'SELECT name FROM sqlite_master WHERE type = \'table\' AND name NOT LIKE \'sqlite_%\'',
    )
    return rows.map((row) => row.name)
}

async function countRows(ds: DataSource, table: string): Promise<number> {
    const rows = await ds.query<{ count: number }[]>(`SELECT COUNT(*) AS count FROM "${table}"`)
    return rows[0]?.count ?? 0
}

describe('Hook / CustomQuery / Resource / DailyCount 实体', () => {
    let ds: DataSource

    beforeEach(async () => {
        ds = new DataSource({
            type: 'better-sqlite3',
            database: ':memory:',
            namingStrategy: new SnakeCaseNamingStrategy(),
            synchronize: true,
            entities: ENTITIES,
        })
        await ds.initialize()
    })

    afterEach(async () => {
        await ds?.destroy()
    })

    it('Hook：默认值、JSON 往返、代理 SET NULL 与关联订阅清理', async () => {
        const hookRepo = ds.getRepository(Hook)
        const feedRepo = ds.getRepository(Feed)
        const proxyRepo = ds.getRepository(ProxyConfig)

        const hook = await hookRepo.save(hookRepo.create({
            userId: 'user-1',
            name: 'Webhook Hook',
            type: 'webhook',
            config: { url: 'https://example.com/hook', method: 'POST' },
            filter: { title: '技术', limit: 10 },
            filterout: { author: 'spam' },
        }))
        expect(hook.id).toBeTruthy()
        expect(hook.isReversed).toBe(false)
        expect(hook.createdAt).toBeInstanceOf(Date)

        const loaded = await hookRepo.findOneBy({ id: hook.id })
        expect(loaded?.config).toEqual({ url: 'https://example.com/hook', method: 'POST' })
        expect(loaded?.filter).toEqual({ title: '技术', limit: 10 })
        expect(loaded?.filterout).toEqual({ author: 'spam' })

        const defaultHook = await hookRepo.save(hookRepo.create({
            userId: 'user-1',
            name: '默认配置 Hook',
            type: 'regular',
        }))
        const defaultLoaded = await hookRepo.findOneBy({ id: defaultHook.id })
        expect(defaultLoaded?.config).toEqual({})
        expect(defaultLoaded?.filter).toEqual({})
        expect(defaultLoaded?.filterout).toEqual({})

        const proxy = await proxyRepo.save(proxyRepo.create({
            userId: 'user-1',
            name: '代理',
            url: 'http://127.0.0.1:7890',
        }))
        const feed = await feedRepo.save(feedRepo.create({
            userId: 'user-1',
            url: 'https://example.com/feed.xml',
            title: '示例订阅',
        }))

        hook.proxyConfigId = proxy.id
        hook.feeds = [feed]
        await hookRepo.save(hook)

        const withRelations = await hookRepo.findOne({
            where: { id: hook.id },
            relations: { proxyConfig: true, feeds: true },
        })
        expect(withRelations?.proxyConfig?.name).toBe('代理')
        expect(withRelations?.feeds?.map((item) => item.id)).toEqual([feed.id])
        expect(await countRows(ds, 'feed_hooks')).toBe(1)

        await proxyRepo.delete(proxy.id)
        expect((await hookRepo.findOneBy({ id: hook.id }))?.proxyConfigId).toBeNull()

        await hookRepo.delete(hook.id)
        expect(await countRows(ds, 'feed_hooks')).toBe(0)
        expect(await feedRepo.findOneBy({ id: feed.id })).not.toBeNull()

        const indexes = await getIndexNames(ds, 'hook')
        expect(indexes).toEqual(expect.arrayContaining(['idx_hook_user_id', 'idx_hook_name']))
    })

    it('HookLog：默认重试次数、文章关联、索引与关联置空/清理', async () => {
        const feed = await ds.getRepository(Feed).save(ds.getRepository(Feed).create({
            userId: 'user-1',
            url: 'https://example.com/log-feed.xml',
            title: '日志订阅',
        }))
        const hook = await ds.getRepository(Hook).save(ds.getRepository(Hook).create({
            userId: 'user-1',
            name: '通知 Hook',
            type: 'notification',
            config: { type: 'WPush', config: {} },
        }))
        const article = await ds.getRepository(Article).save(ds.getRepository(Article).create({
            userId: 'user-1',
            feedId: feed.id,
            guid: 'tag:example.com,2026:log-1',
            title: '日志文章',
        }))

        const hookLogRepo = ds.getRepository(HookLog)
        const log = await hookLogRepo.save(hookLogRepo.create({
            userId: 'user-1',
            hookId: hook.id,
            feedId: feed.id,
            type: 'webhook',
            status: 'unknown',
            articles: [article],
        }))
        expect(log.id).toBeTruthy()
        expect(log.retryCount).toBe(0)
        expect(log.statusCode).toBeNull()

        log.status = 'success'
        log.statusCode = 200
        log.statusText = 'OK'
        log.data = { ok: true }
        log.headers = { 'X-Test': '1' }
        await hookLogRepo.save(log)

        const loaded = await hookLogRepo.findOne({
            where: { id: log.id },
            relations: { hook: true, feed: true, articles: true },
        })
        expect(loaded?.hook?.id).toBe(hook.id)
        expect(loaded?.feed?.id).toBe(feed.id)
        expect(loaded?.articles?.map((item) => item.id)).toEqual([article.id])
        expect(loaded?.data).toEqual({ ok: true })
        expect(loaded?.headers).toEqual({ 'X-Test': '1' })

        const indexes = await getIndexNames(ds, 'hook_log')
        expect(indexes).toEqual(expect.arrayContaining([
            'idx_hook_log_user_id',
            'idx_hook_log_feed_created',
            'idx_hook_log_hook_id',
        ]))

        await ds.getRepository(Hook).delete(hook.id)
        expect((await hookLogRepo.findOneBy({ id: log.id }))?.hookId).toBeNull()

        await ds.getRepository(Feed).delete(feed.id)
        const afterFeedDelete = await hookLogRepo.findOneBy({ id: log.id })
        expect(afterFeedDelete?.feedId).toBeNull()
        expect(await countRows(ds, 'hook_log_articles')).toBe(0)

        await hookLogRepo.delete(log.id)
        expect(await hookLogRepo.findOneBy({ id: log.id })).toBeNull()
    })

    it('HookLog：删除 Article 级联清理连接表但保留日志记录', async () => {
        const feed = await ds.getRepository(Feed).save(ds.getRepository(Feed).create({
            userId: 'user-1',
            url: 'https://example.com/article-cascade-feed.xml',
            title: '文章级联订阅',
        }))
        const hook = await ds.getRepository(Hook).save(ds.getRepository(Hook).create({
            userId: 'user-1',
            name: '文章级联 Hook',
            type: 'webhook',
            config: { url: 'https://example.com/hook' },
        }))
        const article = await ds.getRepository(Article).save(ds.getRepository(Article).create({
            userId: 'user-1',
            feedId: feed.id,
            guid: 'tag:example.com,2026:article-cascade-1',
            title: '待删除文章',
        }))
        const log = await ds.getRepository(HookLog).save(ds.getRepository(HookLog).create({
            userId: 'user-1',
            hookId: hook.id,
            feedId: feed.id,
            type: 'webhook',
            status: 'success',
            articles: [article],
        }))
        expect(await countRows(ds, 'hook_log_articles')).toBe(1)

        await ds.getRepository(Article).delete(article.id)
        expect(await countRows(ds, 'hook_log_articles')).toBe(0)
        const loaded = await ds.getRepository(HookLog).findOne({
            where: { id: log.id },
            relations: { articles: true },
        })
        expect(loaded).not.toBeNull()
        expect(loaded?.articles).toEqual([])
    })

    it('CustomQuery：自动生成 key、唯一约束、分类/订阅关联与清理', async () => {
        const category = await ds.getRepository(Category).save(ds.getRepository(Category).create({
            userId: 'user-1',
            name: '技术',
        }))
        const feed = await ds.getRepository(Feed).save(ds.getRepository(Feed).create({
            userId: 'user-1',
            url: 'https://example.com/query-feed.xml',
            title: '查询订阅',
            categoryId: category.id,
        }))

        const queryRepo = ds.getRepository(CustomQuery)
        const query = await queryRepo.save(queryRepo.create({
            userId: 'user-1',
            name: '技术查询',
            scope: 'category',
            format: 'atom',
            useAiSummary: true,
            appendAiSummary: true,
            filter: { title: '技术' },
            filterout: { author: 'spam' },
            categories: [category],
            feeds: [feed],
        }))
        expect(query.key).toMatch(/^custom-query-key:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)

        const loaded = await queryRepo.findOne({
            where: { id: query.id },
            relations: { categories: true, feeds: true },
        })
        expect(loaded?.categories?.map((item) => item.id)).toEqual([category.id])
        expect(loaded?.feeds?.map((item) => item.id)).toEqual([feed.id])
        expect(loaded?.filter).toEqual({ title: '技术' })
        expect(loaded?.filterout).toEqual({ author: 'spam' })
        expect(await countRows(ds, 'category_custom_queries')).toBe(1)
        expect(await countRows(ds, 'feed_custom_queries')).toBe(1)

        const indexes = await getIndexNames(ds, 'custom_query')
        expect(indexes).toEqual(expect.arrayContaining(['idx_custom_query_user_id', 'idx_custom_query_key']))

        const explicit = await queryRepo.save(queryRepo.create({
            userId: 'user-1',
            name: '显式 key',
            scope: 'all',
            format: 'rss2.0',
            key: 'custom-query-key:explicit-key',
        }))
        expect(explicit.key).toBe('custom-query-key:explicit-key')

        await expect(queryRepo.save(queryRepo.create({
            userId: 'user-1',
            name: '重复 key',
            scope: 'all',
            format: 'rss2.0',
            key: 'custom-query-key:explicit-key',
        }))).rejects.toThrow()

        await queryRepo.delete(query.id)
        expect(await countRows(ds, 'category_custom_queries')).toBe(0)
        expect(await countRows(ds, 'feed_custom_queries')).toBe(0)
    })

    it('Resource 与 DailyCount：字段往返、默认值与索引', async () => {
        const resourceRepo = ds.getRepository(Resource)
        const resource = await resourceRepo.save(resourceRepo.create({
            userId: 'user-1',
            url: 'https://example.com/image.png',
            name: 'image.png',
            path: '/tmp/image.png',
            type: 'image/png',
            size: 1024,
            hash: 'd41d8cd98f00b204e9800998ecf8427e',
            status: 'success',
        }))
        const loadedResource = await resourceRepo.findOneBy({ id: resource.id })
        expect(loadedResource).toMatchObject({
            url: 'https://example.com/image.png',
            name: 'image.png',
            path: '/tmp/image.png',
            type: 'image/png',
            size: 1024,
            hash: 'd41d8cd98f00b204e9800998ecf8427e',
            status: 'success',
        })
        expect(await getIndexNames(ds, 'resource')).toEqual(expect.arrayContaining(['idx_resource_user_id', 'idx_resource_hash']))

        const dailyRepo = ds.getRepository(DailyCount)
        const daily = await dailyRepo.save(dailyRepo.create({ date: '2026-12-22' }))
        const loadedDaily = await dailyRepo.findOneBy({ id: daily.id })
        expect(loadedDaily).toMatchObject({
            date: '2026-12-22',
            articleCount: 0,
            resourceCount: 0,
            webhookLogCount: 0,
            feedCount: 0,
            categoryCount: 0,
            hookCount: 0,
            customQueryCount: 0,
            proxyConfigCount: 0,
            userCount: 0,
        })
        expect(loadedDaily?.rawDate).toBeNull()
        expect(await getIndexNames(ds, 'daily_count')).toEqual(expect.arrayContaining([
            'idx_daily_count_date',
            'idx_daily_count_raw_date',
        ]))
    })

    it('使用显式连接表名与预期列', async () => {
        const tables = await getTableNames(ds)
        expect(tables).toEqual(expect.arrayContaining([
            'hook',
            'hook_log',
            'custom_query',
            'resource',
            'daily_count',
            'feed_hooks',
            'category_custom_queries',
            'feed_custom_queries',
            'hook_log_articles',
        ]))

        const columnExpectations: Record<string, string[]> = {
            feed_hooks: ['hook_id', 'feed_id'],
            category_custom_queries: ['custom_query_id', 'category_id'],
            feed_custom_queries: ['custom_query_id', 'feed_id'],
            hook_log_articles: ['hook_log_id', 'article_id'],
        }
        for (const [table, columns] of Object.entries(columnExpectations)) {
            const rows = await ds.query<{ name: string }[]>(`PRAGMA table_info("${table}")`)
            expect(rows.map((row) => row.name)).toEqual(columns)
        }
    })
})
