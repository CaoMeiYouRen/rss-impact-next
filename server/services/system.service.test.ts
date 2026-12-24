import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DataSource } from 'typeorm'
import { SystemService } from './system.service'
import { SnakeCaseNamingStrategy } from '@/server/database/naming-strategy'
import { Account } from '@/server/entities/account.entity'
import { Article } from '@/server/entities/article.entity'
import { Category } from '@/server/entities/category.entity'
import { CustomQuery } from '@/server/entities/custom-query.entity'
import { DailyCount } from '@/server/entities/daily-count.entity'
import { Feed } from '@/server/entities/feed.entity'
import { Hook } from '@/server/entities/hook.entity'
import { HookLog } from '@/server/entities/hook-log.entity'
import { ProxyConfig } from '@/server/entities/proxy-config.entity'
import { Resource } from '@/server/entities/resource.entity'
import { Session } from '@/server/entities/session.entity'
import { User, UserRole } from '@/server/entities/user.entity'
import { logger } from '@/server/utils/logger'
import { Verification } from '@/server/entities/verification.entity'

const ENTITIES = [User, Session, Account, Category, Feed, Article, ProxyConfig, Hook, HookLog, CustomQuery, Resource, DailyCount, Verification]

describe('SystemService', () => {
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
        if (ds?.isInitialized) {
            await ds.destroy()
        }
    })

    it('系统信息脱敏：只返回运行时与数据库指标，不含环境变量/路径/密钥', async () => {
        const service = new SystemService(ds, {
            DATABASE_TYPE: 'sqlite',
            DB_PATH: '/tmp/secret-path/should-not-leak.db',
            BETTER_AUTH_SECRET: 'super-secret-value-should-not-leak',
            DB_PASSWORD: 'db-password-should-not-leak',
        })
        const info = await service.getSystemInfo()
        expect(info.runtime.nodeVersion).toBe(process.version)
        expect(info.runtime.cpuCount).toBeGreaterThan(0)
        expect(info.database.type).toBe('sqlite')
        expect(info.database.tableCount).toBeGreaterThan(0)
        expect(info.database.indexCount).toBeGreaterThan(0)
        const serialized = JSON.stringify(info)
        expect(serialized).not.toContain('should-not-leak')
        expect(serialized).not.toContain('/tmp/secret-path')
        expect(serialized).not.toContain('BETTER_AUTH_SECRET')
        expect(serialized).not.toContain('DB_PASSWORD')
    })

    it('SQLite VACUUM 仅在 SQLite 时允许并写入审计日志', async () => {
        const infoSpy = vi.spyOn(logger, 'info').mockImplementation(() => undefined)
        try {
            const sqliteService = new SystemService(ds, { DATABASE_TYPE: 'sqlite' })
            await expect(sqliteService.vacuumSqlite('actor-1')).resolves.toEqual({ vacuumed: true })

            const postgresService = new SystemService(ds, { DATABASE_TYPE: 'postgres' })
            await expect(postgresService.vacuumSqlite('actor-1')).rejects.toThrow('仅 SQLite 数据库支持 VACUUM')

            const auditCalls = infoSpy.mock.calls.filter((call) => call[0] === '[admin-audit]')
            expect(auditCalls).toHaveLength(1)
            expect(auditCalls[0]?.[1]).toMatchObject({ action: 'system.sqlite-vacuum', actorId: 'actor-1' })
        } finally {
            infoSpy.mockRestore()
        }
    })

    it('空订阅清理：禁用未关联 Hook/自定义查询的启用订阅，保留有引用的订阅', async () => {
        const feedRepo = ds.getRepository(Feed)
        const categoryRepo = ds.getRepository(Category)
        const hookRepo = ds.getRepository(Hook)
        const queryRepo = ds.getRepository(CustomQuery)
        const userRepo = ds.getRepository(User)
        const user = await userRepo.save(userRepo.create({ email: 'sys@example.com', name: 'Sys', role: UserRole.USER }))
        const other = await userRepo.save(userRepo.create({ email: 'other@example.com', name: 'Other', role: UserRole.USER }))

        const emptyFeed = await feedRepo.save(feedRepo.create({ userId: user.id, url: 'https://example.com/empty.xml', title: 'Empty' }))
        const hookFeed = await feedRepo.save(feedRepo.create({ userId: user.id, url: 'https://example.com/hook.xml', title: 'Hook' }))
        const queryFeed = await feedRepo.save(feedRepo.create({ userId: user.id, url: 'https://example.com/query.xml', title: 'Query' }))
        const category = await categoryRepo.save(categoryRepo.create({ userId: user.id, name: 'Cat' }))
        const categoryFeed = await feedRepo.save(feedRepo.create({ userId: user.id, url: 'https://example.com/cat.xml', title: 'CatFeed', categoryId: category.id }))
        const allScopeUser = await userRepo.save(userRepo.create({ email: 'allscope@example.com', name: 'All', role: UserRole.USER }))
        const allScopeFeed = await feedRepo.save(feedRepo.create({ userId: allScopeUser.id, url: 'https://example.com/all.xml', title: 'AllFeed' }))
        const crossUserFeed = await feedRepo.save(feedRepo.create({ userId: user.id, url: 'https://example.com/cross.xml', title: 'Cross' }))
        const alreadyDisabled = await feedRepo.save(feedRepo.create({ userId: user.id, url: 'https://example.com/off.xml', title: 'Off', isEnabled: false }))

        // Hook 关联到 hookFeed（同用户）
        const hook = await hookRepo.save(hookRepo.create({
            userId: user.id,
            name: 'Hook',
            type: 'webhook',
            config: {},
            filter: {},
            filterout: {},
            isReversed: false,
            feeds: [hookFeed],
        }))
        // 自定义查询直接关联 queryFeed
        await queryRepo.save(queryRepo.create({
            userId: user.id,
            name: 'Q',
            scope: 'feed',
            format: 'rss',
            useAiSummary: false,
            appendAiSummary: false,
            filter: {},
            filterout: {},
            feeds: [queryFeed],
        }))
        // 分类范围自定义查询保护 categoryFeed
        await queryRepo.save(queryRepo.create({
            userId: user.id,
            name: 'CatQ',
            scope: 'category',
            format: 'rss',
            useAiSummary: false,
            appendAiSummary: false,
            filter: {},
            filterout: {},
            categories: [category],
        }))
        // 全量查询保护该用户全部订阅
        await queryRepo.save(queryRepo.create({
            userId: allScopeUser.id,
            name: 'AllQ',
            scope: 'all',
            format: 'rss',
            useAiSummary: false,
            appendAiSummary: false,
            filter: {},
            filterout: {},
        }))
        // 跨用户 Hook 不应保护 crossUserFeed
        await hookRepo.save(hookRepo.create({
            userId: other.id,
            name: 'OtherHook',
            type: 'webhook',
            config: {},
            filter: {},
            filterout: {},
            isReversed: false,
            feeds: [crossUserFeed],
        }))

        const infoSpy = vi.spyOn(logger, 'info').mockImplementation(() => undefined)
        const service = new SystemService(ds, { DATABASE_TYPE: 'sqlite' })
        let result: Awaited<ReturnType<SystemService['disableEmptyFeeds']>>
        try {
            result = await service.disableEmptyFeeds('actor-1')
            const auditCalls = infoSpy.mock.calls.filter((call) => call[0] === '[admin-audit]')
            expect(auditCalls).toHaveLength(1)
            expect(auditCalls[0]?.[1]).toMatchObject({
                action: 'system.disable-empty-feeds',
                actorId: 'actor-1',
                details: { disabledCount: 2, skippedCount: 4 },
            })
        } finally {
            infoSpy.mockRestore()
        }
        expect(result.disabledFeedIds.sort()).toEqual([emptyFeed.id, crossUserFeed.id].sort())
        expect(result.disabledCount).toBe(2)
        expect(result.totalEnabled).toBe(6)
        expect(result.skippedCount).toBe(4)

        expect((await feedRepo.findOne({ where: { id: emptyFeed.id } }))?.isEnabled).toBe(false)
        expect((await feedRepo.findOne({ where: { id: hookFeed.id } }))?.isEnabled).toBe(true)
        expect((await feedRepo.findOne({ where: { id: queryFeed.id } }))?.isEnabled).toBe(true)
        expect((await feedRepo.findOne({ where: { id: categoryFeed.id } }))?.isEnabled).toBe(true)
        expect((await feedRepo.findOne({ where: { id: allScopeFeed.id } }))?.isEnabled).toBe(true)
        expect((await feedRepo.findOne({ where: { id: alreadyDisabled.id } }))?.isEnabled).toBe(false)
        expect(hook.id).toBeTruthy()
    })
})
