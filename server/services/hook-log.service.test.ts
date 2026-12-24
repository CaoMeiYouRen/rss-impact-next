import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DataSource } from 'typeorm'
import { HookLogService } from './hook-log.service'
import { REDACTED_VALUE, LOG_SAVE_MAX_BYTES } from './hook-log-sanitize'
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

describe('HookLogService', () => {
    let ds: DataSource
    let service: HookLogService
    let feed: Feed
    let hook: Hook
    let article: Article

    beforeEach(async () => {
        ds = new DataSource({
            type: 'better-sqlite3',
            database: ':memory:',
            namingStrategy: new SnakeCaseNamingStrategy(),
            synchronize: true,
            entities: ENTITIES,
        })
        await ds.initialize()
        service = new HookLogService(ds)
        const feedRepo = ds.getRepository(Feed)
        feed = await feedRepo.save(feedRepo.create({
            userId: 'user-1',
            url: 'https://example.com/feed.xml',
            title: '测试源',
        }))
        const hookRepo = ds.getRepository(Hook)
        hook = await hookRepo.save(hookRepo.create({
            userId: 'user-1',
            name: 'Webhook',
            type: 'webhook',
            config: { url: 'https://example.com/hook' },
        }))
        const articleRepo = ds.getRepository(Article)
        article = await articleRepo.save(articleRepo.create({
            userId: 'user-1',
            feedId: feed.id,
            guid: 'https://example.com/post/1',
            title: '文章 1',
        }))
    })

    afterEach(async () => {
        await ds?.destroy()
    })

    it('执行前写入 unknown 日志并关联文章，完成后更新状态', async () => {
        const log = await service.startLog({
            userId: 'user-1',
            hookId: hook.id,
            feedId: feed.id,
            type: 'webhook',
            articles: [article],
        })
        expect(log.status).toBe('unknown')
        expect(log.retryCount).toBe(0)
        expect(log.type).toBe('webhook')

        const detail = await service.getForUser('user-1', log.id)
        expect(detail?.articles?.map((item) => item.id)).toEqual([article.id])

        const completed = await service.completeLog(log, {
            status: 'success',
            statusCode: 200,
            statusText: 'OK',
            data: { ok: true },
            headers: { 'content-type': 'application/json' },
            retryCount: 1,
        })
        expect(completed?.status).toBe('success')
        expect(completed?.statusCode).toBe(200)
        expect(completed?.statusText).toBe('OK')
        expect(completed?.data).toEqual({ ok: true })
        expect(completed?.headers).toEqual({ 'content-type': 'application/json' })
        expect(completed?.retryCount).toBe(1)
    })

    it('写入 data/headers 前自动脱敏与截断', async () => {
        const log = await service.startLog({
            userId: 'user-1',
            hookId: hook.id,
            feedId: feed.id,
            type: 'webhook',
        })
        const longBody = {
            token: 'secret-token',
            authorization: 'Bearer x',
            content: 'x'.repeat(LOG_SAVE_MAX_BYTES + 100),
        }
        const completed = await service.completeLog(log, {
            status: 'success',
            statusCode: 200,
            data: longBody,
            headers: {
                'Set-Cookie': 'sid=secret',
                'x-custom': 'visible',
            },
        })
        expect(JSON.stringify(completed?.data)).not.toContain('secret-token')
        expect(JSON.stringify(completed?.data)).not.toContain('Bearer x')
        const data = completed?.data as { truncated: boolean, preview: string }
        expect(data.truncated).toBe(true)
        expect(completed?.headers).toEqual({
            'Set-Cookie': REDACTED_VALUE,
            'x-custom': 'visible',
        })
    })

    it('failLog 记录脱敏错误摘要与状态码', async () => {
        const log = await service.startLog({
            userId: 'user-1',
            hookId: hook.id,
            feedId: feed.id,
            type: 'webhook',
        })
        const error = Object.assign(new Error('upstream failed'), {
            code: 'ERR_BAD_RESPONSE',
            response: {
                status: 502,
                statusText: 'Bad Gateway',
                headers: { 'set-cookie': 'secret' },
                data: { token: 'secret-token', detail: 'bad' },
            },
        })
        const failed = await service.failLog(log, error, {
            headers: { 'set-cookie': 'secret', 'x-trace': 'trace-1' },
        })
        expect(failed?.status).toBe('fail')
        expect(failed?.statusCode).toBe(502)
        expect(failed?.statusText).toBe('Bad Gateway')
        expect(JSON.stringify(failed?.data)).not.toContain('secret-token')
        expect((failed?.data as { response: { token: string } }).response.token).toBe(REDACTED_VALUE)
        const headers = (failed?.headers ?? {})
        expect(headers['set-cookie']).toBe(REDACTED_VALUE)
        expect(headers['x-trace']).toBe('trace-1')
    })

    it('仅允许 notification/webhook 类型写入 HookLog', async () => {
        await expect(service.startLog({
            userId: 'user-1',
            type: 'regular' as never,
        })).rejects.toThrow('HookLog 仅支持 notification/webhook 类型')
    })

    it('按用户分页查询与过滤，并隔离其他用户数据', async () => {
        const a = await service.startLog({ userId: 'user-1', hookId: hook.id, feedId: feed.id, type: 'notification' })
        const b = await service.startLog({ userId: 'user-1', type: 'webhook' })
        const c = await service.startLog({ userId: 'user-2', type: 'webhook' })
        await service.completeLog(a, { status: 'success', statusCode: 200 })
        await service.completeLog(b, { status: 'fail', statusCode: 500 })
        await service.completeLog(c, { status: 'success', statusCode: 200 })

        const allUser1 = await service.listByUser('user-1')
        expect(allUser1.total).toBe(2)
        expect(allUser1.items.map((item) => item.id).sort()).toEqual([a.id, b.id].sort())
        expect(allUser1.items.every((item) => item.userId === 'user-1')).toBe(true)

        const byType = await service.listByUser('user-1', { type: 'notification' })
        expect(byType.items.map((item) => item.id)).toEqual([a.id])

        const byStatus = await service.listByUser('user-1', { status: 'fail' })
        expect(byStatus.items.map((item) => item.id)).toEqual([b.id])

        const byHook = await service.listByUser('user-1', { hookId: hook.id })
        expect(byHook.items.map((item) => item.id)).toEqual([a.id])

        const byFeed = await service.listByUser('user-1', { feedId: feed.id })
        expect(byFeed.items.map((item) => item.id)).toEqual([a.id])

        const paged = await service.listByUser('user-1', { page: 2, limit: 1 })
        expect(paged.total).toBe(2)
        expect(paged.items).toHaveLength(1)
        expect(paged.totalPages).toBe(2)

        // 严格按 userId 隔离
        expect(await service.getForUser('user-2', a.id)).toBeNull()
        expect(await service.getForUser('user-1', c.id)).toBeNull()
    })

    it('统计 feed 在时间窗口内的日志数', async () => {
        const repo = ds.getRepository(HookLog)
        const old = await service.startLog({ userId: 'user-1', feedId: feed.id, type: 'webhook' })
        await repo.update(old.id, { createdAt: new Date('2026-01-01T00:00:00.000Z') })
        await service.startLog({ userId: 'user-1', feedId: feed.id, type: 'webhook' })
        const count = await service.countRecentByFeed(feed.id, new Date(Date.now() - 60 * 60 * 1000))
        expect(count).toBe(1)
    })

    it('关联文章二次按 userId 过滤：不关联其他用户文章，详情/摘要仅返回本人文章', async () => {
        const articleRepo = ds.getRepository(Article)
        const foreign = await articleRepo.save(articleRepo.create({
            userId: 'user-2',
            guid: 'https://example.com/post/foreign',
            title: '他人文章',
        }))
        const ownArticle = await articleRepo.save(articleRepo.create({
            userId: 'user-1',
            feedId: feed.id,
            guid: 'https://example.com/post/own',
            title: '本人文章',
            link: 'https://example.com/own',
        }))

        const log = await service.startLog({
            userId: 'user-1',
            feedId: feed.id,
            type: 'webhook',
            articles: [ownArticle, foreign],
        })
        const detail = await service.getForUser('user-1', log.id)
        expect(detail?.articles?.map((item) => item.id)).toEqual([ownArticle.id])

        // 即使旧数据/异常写入把他人文章关联进来，详情与列表摘要也不返回
        await ds.createQueryBuilder().relation(HookLog, 'articles').of(log).add(foreign)
        const filteredDetail = await service.getDetailForUser('user-1', log.id)
        expect(filteredDetail?.articles.map((item) => item.id)).toEqual([ownArticle.id])
        const summaries = await service.listSummariesByUser('user-1')
        expect(summaries.items.find((item) => item.id === log.id)?.articles.map((item) => item.id)).toEqual([ownArticle.id])
    })
})
