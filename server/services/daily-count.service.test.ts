import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DataSource } from 'typeorm'
import { DailyCountService, formatDateOnly, parseDateOnly, resolveDayRange } from './daily-count.service'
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
import { Account } from '@/server/entities/account.entity'
import { Session } from '@/server/entities/session.entity'
import { User, UserRole } from '@/server/entities/user.entity'
import { Verification } from '@/server/entities/verification.entity'

const ENTITIES = [User, Session, Account, Category, Feed, Article, ProxyConfig, Hook, HookLog, CustomQuery, Resource, DailyCount, Verification]

/** TypeORM SQLite datetime 以 UTC 字符串存储（YYYY-MM-DD HH:mm:ss.SSS） */
function formatUtcDateTime(date: Date): string {
    const pad = (value: number): string => String(value).padStart(2, '0')
    return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}.${String(date.getUTCMilliseconds()).padStart(3, '0')}`
}

describe('DailyCountService', () => {
    let ds: DataSource
    let service: DailyCountService

    beforeEach(async () => {
        ds = new DataSource({
            type: 'better-sqlite3',
            database: ':memory:',
            namingStrategy: new SnakeCaseNamingStrategy(),
            synchronize: true,
            entities: ENTITIES,
        })
        await ds.initialize()
        service = new DailyCountService(ds)
    })

    afterEach(async () => {
        if (ds?.isInitialized) {
            await ds.destroy()
        }
    })

    it('日期解析与自然日边界按本地时区', () => {
        const date = parseDateOnly('2026-12-24')
        expect(formatDateOnly(date)).toBe('2026-12-24')
        const range = resolveDayRange(date)
        expect(range.date).toBe('2026-12-24')
        expect(range.start.getHours()).toBe(0)
        expect(range.end.getHours()).toBe(23)
        expect(range.end.getMinutes()).toBe(59)
        expect(() => parseDateOnly('2026-02-30')).toThrow('日期格式无效')
        expect(() => parseDateOnly('2026/12/24')).toThrow('日期格式无效')
    })

    it('按日聚合各类计数并幂等 upsert（取最大值、全 0 跳过）', async () => {
        const fixedDate = '2026-12-24'
        const fixedIso = new Date(2026, 11, 24, 12, 0, 0).toISOString()
        const userRepo = ds.getRepository(User)
        const user = await userRepo.save(userRepo.create({ email: 'count@example.com', name: 'Count', role: UserRole.USER }))
        await ds.query('UPDATE "user" SET created_at = ? WHERE id = ?', [fixedIso, user.id])
        const feedRepo = ds.getRepository(Feed)
        const feed = await feedRepo.save(feedRepo.create({ userId: user.id, url: 'https://example.com/a.xml', title: 'A' }))
        await ds.query('UPDATE feed SET created_at = ? WHERE id = ?', [formatUtcDateTime(new Date(fixedIso)), feed.id])
        const articleRepo = ds.getRepository(Article)
        const article = await articleRepo.save(articleRepo.create({ userId: user.id, guid: 'g-1', title: 'One' }))
        await ds.query('UPDATE article SET created_at = ? WHERE id = ?', [formatUtcDateTime(new Date(fixedIso)), article.id])

        const counts = await service.countForDate(fixedDate)
        expect(counts).toMatchObject({
            articleCount: 1,
            feedCount: 1,
            userCount: 1,
            resourceCount: 0,
            webhookLogCount: 0,
        })

        const first = await service.upsertForDate(fixedDate)
        expect(first.action).toBe('created')
        expect(first.values.articleCount).toBe(1)

        const second = await service.upsertForDate(fixedDate)
        expect(second.action).toBe('unchanged')

        // 新增数据后重算应取较大值
        const secondArticle = await articleRepo.save(articleRepo.create({ userId: user.id, guid: 'g-2', title: 'Two' }))
        await ds.query('UPDATE article SET created_at = ? WHERE id = ?', [formatUtcDateTime(new Date(fixedIso)), secondArticle.id])
        const third = await service.upsertForDate(fixedDate)
        expect(third.action).toBe('updated')
        expect(third.values.articleCount).toBe(2)

        // 即使后续数据减少也不回退（幂等保留较大值）
        await articleRepo.delete({ userId: user.id })
        const fourth = await service.upsertForDate(fixedDate)
        expect(fourth.action).toBe('unchanged')
        expect(fourth.values.articleCount).toBe(2)

        const skipped = await service.upsertForDate('2020-01-01')
        expect(skipped.action).toBe('skipped')
        expect(await ds.getRepository(DailyCount).findOne({ where: { date: '2020-01-01' } })).toBeNull()
    })

    it('按自然日边界归属文章与 Better-Auth ISO 时间用户', async () => {
        const articleRepo = ds.getRepository(Article)
        const article = await articleRepo.save(articleRepo.create({ userId: 'u1', guid: 'boundary' }))
        const userRepo = ds.getRepository(User)
        const user = await userRepo.save(userRepo.create({ email: 'iso@example.com', name: 'ISO', role: UserRole.USER }))
        const now = new Date()
        const today = resolveDayRange(now)
        const yesterdayEnd = new Date(today.start.getTime() - 1)
        await ds.query('UPDATE article SET created_at = ? WHERE id = ?', [formatUtcDateTime(yesterdayEnd), article.id])
        // 模拟 Better-Auth 写入的 ISO 格式（含 T/Z）
        await ds.query('UPDATE "user" SET created_at = ? WHERE id = ?', [now.toISOString(), user.id])

        const todayCounts = await service.countForDate(today.date)
        expect(todayCounts.articleCount).toBe(0)
        expect(todayCounts.userCount).toBe(1)
        const yesterdayRange = resolveDayRange(new Date(today.start.getTime() - 24 * 60 * 60 * 1000))
        const yesterdayCounts = await service.countForDate(yesterdayRange.date)
        expect(yesterdayCounts.articleCount).toBe(1)
        expect(yesterdayCounts.userCount).toBe(0)
    })

    it('重算最近 N 天（含今天）并校验范围', async () => {
        const today = new Date(2026, 11, 24, 10, 0, 0)
        const userRepo = ds.getRepository(User)
        const user = await userRepo.save(userRepo.create({ email: 'recount@example.com', name: 'Recount', role: UserRole.USER }))
        await ds.query('UPDATE "user" SET created_at = ? WHERE id = ?', [today.toISOString(), user.id])
        const result = await service.recount(2, { today })
        expect(result.dayNum).toBe(2)
        expect(result.results.map((item) => item.date)).toEqual(['2026-12-23', '2026-12-24'])
        expect(result.skipped).toBe(1)
        expect(result.created).toBe(1)

        const repeat = await service.recount(2, { today })
        expect(repeat.created).toBe(0)
        expect(repeat.unchanged).toBe(1)

        await expect(service.recount(0)).rejects.toThrow('重新统计天数必须在 1-365 之间')
        await expect(service.recount(366)).rejects.toThrow('重新统计天数必须在 1-365 之间')
    })

    it('列表按日期倒序、支持日期范围/分页并校验日期', async () => {
        const repo = ds.getRepository(DailyCount)
        await repo.save([
            repo.create({ date: '2026-12-22', rawDate: parseDateOnly('2026-12-22'), articleCount: 1 }),
            repo.create({ date: '2026-12-23', rawDate: parseDateOnly('2026-12-23'), articleCount: 2 }),
            repo.create({ date: '2026-12-24', rawDate: parseDateOnly('2026-12-24'), articleCount: 3 }),
        ])
        const all = await service.list({ page: 1, limit: 2 })
        expect(all.total).toBe(3)
        expect(all.totalPages).toBe(2)
        expect(all.items.map((item) => item.date)).toEqual(['2026-12-24', '2026-12-23'])

        const ranged = await service.list({ page: 1, limit: 20, startDate: '2026-12-23', endDate: '2026-12-24' })
        expect(ranged.total).toBe(2)
        expect(ranged.items.map((item) => item.date)).toEqual(['2026-12-24', '2026-12-23'])

        const fromOnly = await service.list({ page: 1, limit: 20, startDate: '2026-12-24' })
        expect(fromOnly.items.map((item) => item.date)).toEqual(['2026-12-24'])

        await expect(service.list({ page: 1, limit: 20, startDate: '2026-12-25', endDate: '2026-12-24' })).rejects.toThrow('开始日期不能晚于结束日期')
        await expect(service.list({ page: 1, limit: 20, startDate: '2026-02-30' })).rejects.toThrow('日期格式无效')
    })
})
