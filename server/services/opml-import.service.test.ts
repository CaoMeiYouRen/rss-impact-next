import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DataSource } from 'typeorm'
import { importOpmlForUser } from './opml-import.service'
import { resolveMaxFeedsPerUser } from './feed-quota.service'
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

function opml(items: string[]): string {
    return `<?xml version="1.0"?><opml version="2.0"><head><title>Import</title></head><body>${items.join('')}</body></opml>`
}

describe('OPML 导入服务', () => {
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

    it('按默认上限解析 MAX_FEEDS_PER_USER（0 表示不限制，非法值回退 500）', () => {
        expect(resolveMaxFeedsPerUser({})).toBe(500)
        expect(resolveMaxFeedsPerUser({ MAX_FEEDS_PER_USER: '0' })).toBe(0)
        expect(resolveMaxFeedsPerUser({ MAX_FEEDS_PER_USER: '20' })).toBe(20)
        expect(resolveMaxFeedsPerUser({ MAX_FEEDS_PER_USER: '-1' })).toBe(500)
        expect(resolveMaxFeedsPerUser({ MAX_FEEDS_PER_USER: 'abc' })).toBe(500)
    })

    it('导入有效订阅与分类、跳过重复/非法 URL，默认停用且不立即抓取', async () => {
        const feedRepo = ds.getRepository(Feed)
        const existing = await feedRepo.save(feedRepo.create({
            userId: 'user-1',
            url: 'https://example.com/dup.xml',
            title: '已存在',
        }))
        const result = await importOpmlForUser({
            dataSource: ds,
            userId: 'user-1',
            content: opml([
                '<outline text="技术"><outline text="新源" type="rss" xmlUrl="https://example.com/new.xml" /></outline>',
                '<outline text="重复" type="rss" xmlUrl="https://example.com/dup.xml" />',
                '<outline text="非法" type="rss" xmlUrl="ftp://example.com/bad.xml" />',
                '<outline text="同文件重复" type="rss" xmlUrl="https://example.com/new.xml" />',
            ]),
        })
        expect(result).toMatchObject({ total: 4, imported: 1, skipped: 2, failed: 1 })
        expect(result.categoryNames).toEqual(['技术'])
        const feeds = await feedRepo.find({ where: { userId: 'user-1' } })
        expect(feeds).toHaveLength(2)
        const imported = feeds.find((feed) => feed.id !== existing.id)!
        expect(imported).toMatchObject({ url: 'https://example.com/new.xml', isEnabled: false })
        expect(imported.categoryId).toBeTruthy()
        const categories = await ds.getRepository(Category).find({ where: { userId: 'user-1' } })
        expect(categories.map((category) => category.name)).toEqual(['技术'])
    })

    it('超过每用户订阅上限时抛出 400 并回滚本次已写入的分类与订阅', async () => {
        const feedRepo = ds.getRepository(Feed)
        await feedRepo.save(feedRepo.create({
            userId: 'user-1',
            url: 'https://example.com/existing.xml',
            title: '已有源',
        }))
        const quotaError = await importOpmlForUser({
            dataSource: ds,
            userId: 'user-1',
            maxFeedsPerUser: 2,
            content: opml([
                '<outline text="应回滚分类"><outline text="新源1" type="rss" xmlUrl="https://example.com/new1.xml" /></outline>',
                '<outline text="超限" type="rss" xmlUrl="https://example.com/new2.xml" />',
            ]),
        }).catch((error: unknown) => error) as Error & { statusCode?: number }
        expect(quotaError.statusCode).toBe(400)
        expect(quotaError.message).toContain('订阅源数量超过上限')
        expect(await feedRepo.count({ where: { userId: 'user-1' } })).toBe(1)
        expect(await ds.getRepository(Category).count({ where: { userId: 'user-1' } })).toBe(0)
    })

    it('上限为 0 表示不限制订阅数量', async () => {
        const result = await importOpmlForUser({
            dataSource: ds,
            userId: 'user-1',
            maxFeedsPerUser: 0,
            content: opml([
                '<outline text="a" type="rss" xmlUrl="https://example.com/a.xml" />',
                '<outline text="b" type="rss" xmlUrl="https://example.com/b.xml" />',
            ]),
        })
        expect(result.imported).toBe(2)
    })

    it('写入过程中发生数据库异常时整体回滚（含先前已写入分类与订阅）', async () => {
        await ds.query(`CREATE TRIGGER fail_boom_feed BEFORE INSERT ON feed WHEN NEW.url LIKE '%boom%' BEGIN SELECT RAISE(ABORT, 'boom'); END;`)
        await expect(importOpmlForUser({
            dataSource: ds,
            userId: 'user-1',
            content: opml([
                '<outline text="应回滚分类"><outline text="正常1" type="rss" xmlUrl="https://example.com/ok1.xml" /></outline>',
                '<outline text="失败" type="rss" xmlUrl="https://example.com/boom.xml" />',
            ]),
        })).rejects.toThrow()
        expect(await ds.getRepository(Feed).count({ where: { userId: 'user-1' } })).toBe(0)
        expect(await ds.getRepository(Category).count({ where: { userId: 'user-1' } })).toBe(0)
    })
})
