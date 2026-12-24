import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DataSource } from 'typeorm'
import { buildCustomQueryUrl, CustomQueryService, resolvePublicBaseUrl } from './custom-query.service'
import { CustomQueryCache } from './custom-query-cache'
import { SnakeCaseNamingStrategy } from '@/server/database/naming-strategy'
import { Article } from '@/server/entities/article.entity'
import { Category } from '@/server/entities/category.entity'
import { CustomQuery } from '@/server/entities/custom-query.entity'
import { DailyCount } from '@/server/entities/daily-count.entity'
import { Feed } from '@/server/entities/feed.entity'
import { Hook } from '@/server/entities/hook.entity'
import { HookLog } from '@/server/entities/hook-log.entity'
import { ProxyConfig } from '@/server/entities/proxy-config.entity'
import { Resource } from '@/server/entities/resource.entity'

const ENTITIES = [Category, Feed, Article, ProxyConfig, Hook, HookLog, CustomQuery, Resource, DailyCount]

describe('CustomQueryService', () => {
    let ds: DataSource
    let cache: CustomQueryCache
    let service: CustomQueryService
    let category1: Category
    let category2: Category
    let feed1: Feed
    let feed2: Feed

    beforeEach(async () => {
        ds = new DataSource({
            type: 'better-sqlite3',
            database: ':memory:',
            namingStrategy: new SnakeCaseNamingStrategy(),
            synchronize: true,
            entities: ENTITIES,
        })
        await ds.initialize()
        cache = new CustomQueryCache()
        service = new CustomQueryService(ds, cache)
        const categoryRepo = ds.getRepository(Category)
        category1 = await categoryRepo.save(categoryRepo.create({ userId: 'user-1', name: '分类1' }))
        category2 = await categoryRepo.save(categoryRepo.create({ userId: 'user-2', name: '他人分类' }))
        const feedRepo = ds.getRepository(Feed)
        feed1 = await feedRepo.save(feedRepo.create({ userId: 'user-1', url: 'https://example.com/f1.xml', title: 'Feed1', categoryId: category1.id }))
        feed2 = await feedRepo.save(feedRepo.create({ userId: 'user-1', url: 'https://example.com/f2.xml', title: 'Feed2' }))
        const articleRepo = ds.getRepository(Article)
        await articleRepo.save(articleRepo.create({
            userId: 'user-1',
            feedId: feed1.id,
            guid: 'guid-1',
            link: 'https://example.com/post/1',
            title: '技术文章',
            content: '<p>技术正文</p>',
            contentSnippet: '技术摘要',
            summary: '摘要1',
            aiSummary: 'AI 总结1',
            pubDate: new Date(),
            categories: ['技术'],
        }))
        await articleRepo.save(articleRepo.create({
            userId: 'user-1',
            feedId: feed2.id,
            guid: 'guid-2',
            link: 'https://example.com/post/2',
            title: '生活文章',
            content: '<p>生活正文</p>',
            contentSnippet: '生活摘要',
            pubDate: new Date(Date.now() - 24 * 60 * 60 * 1000),
            categories: ['生活'],
        }))
        await articleRepo.save(articleRepo.create({
            userId: 'user-2',
            feedId: null,
            guid: 'guid-other',
            link: 'https://example.com/post/other',
            title: '他人文章',
            content: '他人正文',
            pubDate: new Date(),
        }))
    })

    afterEach(async () => {
        await ds?.destroy()
    })

    it('URL 派生与 base URL 环境优先级', () => {
        const saved = process.env.BETTER_AUTH_URL
        process.env.BETTER_AUTH_URL = 'https://rss.example.com/'
        expect(resolvePublicBaseUrl()).toBe('https://rss.example.com')
        expect(buildCustomQueryUrl({ id: 'q1', key: 'k:1' })).toBe('https://rss.example.com/api/custom-query/rss/q1?key=k%3A1')
        if (saved === undefined) {
            delete process.env.BETTER_AUTH_URL
        } else {
            process.env.BETTER_AUTH_URL = saved
        }
    })

    it('创建/列表/详情/更新/删除：key 生成且不可变、关系归属校验、用户隔离', async () => {
        const created = await service.create('user-1', {
            name: '我的查询',
            scope: 'all',
            format: 'rss2.0',
            useAiSummary: false,
            appendAiSummary: false,
            filter: {},
            filterout: {},
            categoryIds: [],
            feedIds: [feed1.id],
        })
        expect(created.key).toMatch(/^custom-query-key:/)
        expect(created.url).toContain(`/api/custom-query/rss/${created.id}?key=`)
        expect(created.feeds.map((feed) => feed.id)).toEqual([feed1.id])

        const listed = await service.listByUser('user-1', { page: 1, limit: 10 })
        expect(listed.total).toBe(1)
        expect(listed.items[0]!.id).toBe(created.id)
        expect((await service.listByUser('user-2', { page: 1, limit: 10 })).total).toBe(0)
        expect(await service.getForUser('user-2', created.id)).toBeNull()

        const updated = await service.update('user-1', created.id, { name: '改名', format: 'json' })
        expect(updated.name).toBe('改名')
        expect(updated.format).toBe('json')
        expect(updated.key).toBe(created.key)
        expect(updated.url).toBe(created.url)

        await expect(service.update('user-2', created.id, { name: 'hijack' })).rejects.toMatchObject({ statusCode: 404 })
        await expect(service.delete('user-2', created.id)).rejects.toMatchObject({ statusCode: 404 })
        await expect(service.create('user-1', {
            name: '越权分类',
            scope: 'category',
            format: 'rss2.0',
            useAiSummary: false,
            appendAiSummary: false,
            filter: {},
            filterout: {},
            categoryIds: [category2.id],
            feedIds: [],
        })).rejects.toMatchObject({ statusCode: 400 })
        await expect(service.create('user-1', {
            name: '缺分类',
            scope: 'category',
            format: 'rss2.0',
            useAiSummary: false,
            appendAiSummary: false,
            filter: {},
            filterout: {},
            categoryIds: [],
            feedIds: [],
        })).rejects.toMatchObject({ statusCode: 400 })
        await expect(service.create('user-1', {
            name: '越权订阅',
            scope: 'all',
            format: 'rss2.0',
            useAiSummary: false,
            appendAiSummary: false,
            filter: {},
            filterout: {},
            categoryIds: [],
            feedIds: ['no-such-feed'],
        })).rejects.toMatchObject({ statusCode: 400 })

        const deleted = await service.delete('user-1', created.id)
        expect(deleted.id).toBe(created.id)
        expect(await service.getForUser('user-1', created.id)).toBeNull()
    })

    it('公开输出：key 授权（恒定时间比较）、缺失/错误/不存在错误码、跨用户隔离', async () => {
        const created = await service.create('user-1', {
            name: '公开查询',
            scope: 'all',
            format: 'rss2.0',
            useAiSummary: false,
            appendAiSummary: false,
            filter: {},
            filterout: {},
            categoryIds: [],
            feedIds: [],
        })
        const key = created.key!
        await expect(service.renderPublicFeed(created.id, '')).rejects.toMatchObject({ statusCode: 403 })
        const wrongKeyError = await service.renderPublicFeed(created.id, `${key}-wrong`).catch((error: unknown) => error) as Error & { statusCode?: number }
        expect(wrongKeyError.statusCode).toBe(403)
        expect(wrongKeyError.message).not.toContain(key)
        await expect(service.renderPublicFeed('no-such-id', key)).rejects.toMatchObject({ statusCode: 404 })
        await expect(service.renderPublicFeed('', key)).rejects.toMatchObject({ statusCode: 400 })

        const rss = await service.renderPublicFeed(created.id, key)
        expect(rss.headers['Content-Type']).toBe('application/xml; charset=UTF-8')
        expect(rss.body).toContain('<title>公开查询</title>')
        expect(rss.body).toContain('技术文章')
        expect(rss.body).toContain('生活文章')
        expect(rss.body).not.toContain('他人文章')

        // 未绑定用户（userId 为空）与错误 key 返回相同的 403 文案，不泄露绑定状态
        await ds.query('UPDATE custom_query SET user_id = ? WHERE id = ?', ['', created.id])
        const unboundValidKey = await service.renderPublicFeed(created.id, key).catch((error: unknown) => error) as Error & { statusCode?: number }
        expect(unboundValidKey.statusCode).toBe(403)
        expect(unboundValidKey.message).toBe('错误的 key，没有权限访问！')
        const unboundWrongKey = await service.renderPublicFeed(created.id, 'wrong-key').catch((error: unknown) => error) as Error & { statusCode?: number }
        expect(unboundWrongKey.statusCode).toBe(403)
        expect(unboundWrongKey.message).toBe(unboundValidKey.message)
    })

    it('scope/filter/filterout/时间/AI 开关与三格式输出', async () => {
        const feedQuery = await service.create('user-1', {
            name: '订阅查询',
            scope: 'feed',
            format: 'json',
            useAiSummary: true,
            appendAiSummary: true,
            filter: { title: '技术' },
            filterout: { categories: '广告' },
            categoryIds: [],
            feedIds: [feed1.id],
        })
        const json = await service.renderPublicFeed(feedQuery.id, feedQuery.key!)
        expect(json.headers['Content-Type']).toBe('application/feed+json; charset=UTF-8')
        const parsed = JSON.parse(json.body) as { items: { title: string, summary: string, content_html: string, tags: string[] }[] }
        expect(parsed.items).toHaveLength(1)
        expect(parsed.items[0]!.title).toBe('技术文章')
        expect(parsed.items[0]!.summary).toContain('AI 总结1')
        expect(parsed.items[0]!.summary).toContain('技术正文')
        expect(parsed.items[0]!.content_html).toContain('AI 输出：')
        expect(parsed.items[0]!.tags).toEqual(['技术'])

        const categoryQuery = await service.create('user-1', {
            name: '分类查询',
            scope: 'category',
            format: 'atom',
            useAiSummary: false,
            appendAiSummary: false,
            filter: {},
            filterout: {},
            categoryIds: [category1.id],
            feedIds: [],
        })
        const atom = await service.renderPublicFeed(categoryQuery.id, categoryQuery.key!)
        expect(atom.headers['Content-Type']).toBe('application/xml; charset=UTF-8')
        expect(atom.body).toContain('<feed xmlns="http://www.w3.org/2005/Atom">')
        expect(atom.body).toContain('技术文章')
        expect(atom.body).not.toContain('生活文章')

        const timeQuery = await service.create('user-1', {
            name: '时间查询',
            scope: 'all',
            format: 'rss2.0',
            useAiSummary: false,
            appendAiSummary: false,
            filter: { time: 60 * 60 * 2 },
            filterout: {},
            categoryIds: [],
            feedIds: [],
        })
        const timed = await service.renderPublicFeed(timeQuery.id, timeQuery.key!)
        expect(timed.body).toContain('技术文章')
        expect(timed.body).not.toContain('生活文章')
    })

    it('空 pubDate 文章安全输出；更新/删除使缓存失效', async () => {
        const query = await service.create('user-1', {
            name: '缓存查询',
            scope: 'all',
            format: 'rss2.0',
            useAiSummary: false,
            appendAiSummary: false,
            filter: {},
            filterout: {},
            categoryIds: [],
            feedIds: [],
        })
        const repo = ds.getRepository(Article)
        await repo.save(repo.create({
            userId: 'user-1', feedId: feed1.id, guid: 'guid-empty-date', title: '无日期文章', content: '正文', pubDate: null,
        }))
        const first = await service.renderPublicFeed(query.id, query.key!)
        expect(first.body).toContain('无日期文章')
        expect(cache.size).toBeGreaterThan(0)

        // 新增文章在缓存未失效前不出现
        await repo.save(repo.create({
            userId: 'user-1', feedId: feed1.id, guid: 'guid-added', title: '新增文章', content: '正文', pubDate: new Date(),
        }))
        const cached = await service.renderPublicFeed(query.id, query.key!)
        expect(cached.body).not.toContain('新增文章')

        // 更新后缓存失效
        await service.update('user-1', query.id, { name: '缓存查询2' })
        const afterUpdate = await service.renderPublicFeed(query.id, query.key!)
        expect(afterUpdate.body).toContain('新增文章')
        expect(afterUpdate.body).toContain('<title>缓存查询2</title>')

        await service.delete('user-1', query.id)
        expect(cache.get(`${query.id}:${query.key}`)).toBeNull()
    })
})
