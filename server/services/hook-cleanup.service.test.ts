import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DataSource } from 'typeorm'
import { HookCleanupService, resolveLogSaveDays } from './hook-cleanup.service'
import { HookLogService } from './hook-log.service'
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

describe('Hook 清理服务', () => {
    let ds: DataSource
    let savedLogSaveDays: string | undefined

    beforeEach(async () => {
        savedLogSaveDays = process.env.LOG_SAVE_DAYS
        delete process.env.LOG_SAVE_DAYS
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
        if (savedLogSaveDays === undefined) {
            delete process.env.LOG_SAVE_DAYS
        } else {
            process.env.LOG_SAVE_DAYS = savedLogSaveDays
        }
    })

    async function createLog(createdAt: Date): Promise<HookLog> {
        const repo = ds.getRepository(HookLog)
        const log = repo.create({
            userId: 'user-1',
            type: 'webhook',
            status: 'success',
            data: { ok: true },
        })
        await repo.save(log)
        await repo.update(log.id, { createdAt })
        return log
    }

    it('读取 LOG_SAVE_DAYS（默认 30，非法值回退）', () => {
        expect(resolveLogSaveDays({})).toBe(30)
        expect(resolveLogSaveDays({ LOG_SAVE_DAYS: '7' })).toBe(7)
        expect(resolveLogSaveDays({ LOG_SAVE_DAYS: '0' })).toBe(30)
        expect(resolveLogSaveDays({ LOG_SAVE_DAYS: 'abc' })).toBe(30)
    })

    it('清理超过保留期的日志，重复执行幂等', async () => {
        const now = new Date('2026-12-22T04:00:00.000Z')
        const oldLog = await createLog(new Date(now.getTime() - 40 * 24 * 60 * 60 * 1000))
        const recentLog = await createLog(new Date(now.getTime() - 5 * 24 * 60 * 60 * 1000))

        const service = new HookCleanupService(ds)
        const first = await service.cleanupHookLogs(now)
        expect(first.logSaveDays).toBe(30)
        expect(first.deletedLogs).toBe(1)
        expect(await ds.getRepository(HookLog).findOneBy({ id: oldLog.id })).toBeNull()
        expect(await ds.getRepository(HookLog).findOneBy({ id: recentLog.id })).not.toBeNull()

        const second = await service.run(now)
        expect(second.deletedLogs).toBe(0)
        expect(await ds.getRepository(HookLog).count()).toBe(1)
    })

    it('清理日志时级联清理 hook_log_articles 关联表', async () => {
        const now = new Date('2026-12-22T04:00:00.000Z')
        const feed = await ds.getRepository(Feed).save(ds.getRepository(Feed).create({
            userId: 'user-1',
            url: 'https://example.com/feed.xml',
            title: '关联清理源',
        }))
        const article = await ds.getRepository(Article).save(ds.getRepository(Article).create({
            userId: 'user-1',
            feedId: feed.id,
            guid: 'https://example.com/article/1',
            title: '文章',
        }))
        const logService = new HookLogService(ds)
        const log = await logService.startLog({
            userId: 'user-1',
            feedId: feed.id,
            type: 'notification',
            articles: [article],
        })
        await ds.getRepository(HookLog).update(log.id, { createdAt: new Date(now.getTime() - 40 * 24 * 60 * 60 * 1000) })
        const beforeRows = await ds.query<{ count: number }[]>('SELECT COUNT(*) AS count FROM hook_log_articles')
        expect(beforeRows[0]?.count).toBe(1)

        const service = new HookCleanupService(ds)
        const result = await service.cleanupHookLogs(now)
        expect(result.deletedLogs).toBe(1)
        const afterRows = await ds.query<{ count: number }[]>('SELECT COUNT(*) AS count FROM hook_log_articles')
        expect(afterRows[0]?.count).toBe(0)
    })

    it('支持自定义 LOG_SAVE_DAYS', async () => {
        process.env.LOG_SAVE_DAYS = '1'
        const now = new Date('2026-12-22T04:00:00.000Z')
        const log = await createLog(new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000))
        const service = new HookCleanupService(ds)
        const result = await service.cleanupHookLogs(now)
        expect(result.logSaveDays).toBe(1)
        expect(result.deletedLogs).toBe(1)
        expect(await ds.getRepository(HookLog).findOneBy({ id: log.id })).toBeNull()
    })
})
