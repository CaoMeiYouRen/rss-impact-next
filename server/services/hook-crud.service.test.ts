import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DataSource } from 'typeorm'
import { HookCrudService } from './hook-crud.service'
import { HookLogService } from './hook-log.service'
import { HOOK_SECRET_MASK } from './hook-secret'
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

describe('HookCrudService', () => {
    let ds: DataSource
    let service: HookCrudService
    let feed1: Feed
    let feed2: Feed
    let proxy1: ProxyConfig
    let proxy2: ProxyConfig

    beforeEach(async () => {
        ds = new DataSource({
            type: 'better-sqlite3',
            database: ':memory:',
            namingStrategy: new SnakeCaseNamingStrategy(),
            synchronize: true,
            entities: ENTITIES,
        })
        await ds.initialize()
        service = new HookCrudService(ds)
        const feedRepo = ds.getRepository(Feed)
        feed1 = await feedRepo.save(feedRepo.create({ userId: 'user-1', url: 'https://example.com/a.xml', title: 'A' }))
        feed2 = await feedRepo.save(feedRepo.create({ userId: 'user-2', url: 'https://example.com/b.xml', title: 'B' }))
        const proxyRepo = ds.getRepository(ProxyConfig)
        proxy1 = await proxyRepo.save(proxyRepo.create({ userId: 'user-1', name: 'P1', url: 'http://127.0.0.1:7890' }))
        proxy2 = await proxyRepo.save(proxyRepo.create({ userId: 'user-2', name: 'P2', url: 'http://127.0.0.1:7891' }))
    })

    afterEach(async () => {
        await ds?.destroy()
    })

    it('创建/列表/详情/更新/删除：掩码、关联与用户隔离', async () => {
        const created = await service.create('user-1', {
            name: 'Webhook',
            type: 'webhook',
            config: {
                url: 'https://example.com/hook',
                method: 'POST',
                headers: { Authorization: 'Bearer secret', 'X-Custom': 'keep' },
                timeout: 60,
            },
            filter: {},
            filterout: {},
            isReversed: false,
            proxyConfigId: proxy1.id,
            feedIds: [feed1.id],
        } as never)
        expect((created.config as { headers: { Authorization: string } }).headers.Authorization).toBe(HOOK_SECRET_MASK)
        expect((created.config as { headers: { 'X-Custom': string } }).headers['X-Custom']).toBe('keep')
        expect(created.proxyConfigId).toBe(proxy1.id)
        expect((created.feeds as { id: string }[]).map((feed) => feed.id)).toEqual([feed1.id])

        const list = await service.listByUser('user-1', { page: 1, limit: 20 })
        expect(list.total).toBe(1)
        expect(list.items[0]).not.toHaveProperty('config')
        expect(list.items[0]).toMatchObject({ name: 'Webhook', type: 'webhook', isReversed: false })

        const filtered = await service.listByUser('user-1', { page: 1, limit: 20, type: 'webhook', keyword: 'Web', isReversed: false })
        expect(filtered.total).toBe(1)
        expect((await service.listByUser('user-2', { page: 1, limit: 20 })).total).toBe(0)

        const id = created.id as string
        const detail = await service.getForUser('user-1', id)
        expect(detail?.name).toBe('Webhook')
        expect(await service.getForUser('user-2', id)).toBeNull()

        // 掩码/缺省保留已存密钥，仅新值替换
        const updated = await service.update('user-1', id, {
            config: {
                url: 'https://example.com/hook',
                method: 'POST',
                headers: { Authorization: HOOK_SECRET_MASK, 'X-Custom': 'changed' },
                timeout: 60,
            },
            name: 'Webhook 更新',
            feedIds: [feed1.id],
        } as never)
        expect(updated.name).toBe('Webhook 更新')
        expect((updated.config as { headers: { Authorization: string } }).headers.Authorization).toBe(HOOK_SECRET_MASK)
        const savedHook = await ds.getRepository(Hook).findOneByOrFail({ id })
        expect((savedHook.config.headers as Record<string, string>).Authorization).toBe('Bearer secret')
        expect((savedHook.config.headers as Record<string, string>)['X-Custom']).toBe('changed')

        // 跨用户不可见/不可改/不可删
        expect(await service.getForUser('user-2', id)).toBeNull()
        await expect(service.update('user-2', id, { name: 'hijack' } as never)).rejects.toMatchObject({ statusCode: 404 })
        await expect(service.delete('user-2', id)).rejects.toMatchObject({ statusCode: 404 })

        // 日志 hookId 置空，连接表清理
        const logService = new HookLogService(ds)
        const log = await logService.startLog({ userId: 'user-1', hookId: id, feedId: feed1.id, type: 'webhook' })
        const deleted = await service.delete('user-1', id)
        expect(deleted.id).toBe(id)
        expect(await ds.getRepository(Hook).findOneBy({ id })).toBeNull()
        expect((await ds.getRepository(HookLog).findOneByOrFail({ id: log.id })).hookId).toBeNull()
        const joinRows = await ds.query<{ count: number }[]>('SELECT COUNT(*) AS count FROM feed_hooks')
        expect(joinRows[0]?.count).toBe(0)
    })

    it('创建/更新校验关联订阅/代理归属', async () => {
        const base = {
            name: 'Webhook',
            type: 'webhook',
            config: { url: 'https://example.com/hook', method: 'POST', timeout: 60 },
            filter: {},
            filterout: {},
        }
        await expect(service.create('user-1', {
            ...base,
            feedIds: [feed2.id],
        } as never)).rejects.toMatchObject({ statusCode: 400 })
        await expect(service.create('user-1', {
            ...base,
            proxyConfigId: proxy2.id,
        } as never)).rejects.toMatchObject({ statusCode: 400 })

        const created = await service.create('user-1', base as never)
        const id = created.id as string
        await expect(service.update('user-1', id, { feedIds: [feed2.id] } as never)).rejects.toMatchObject({ statusCode: 400 })
        await expect(service.update('user-1', id, { proxyConfigId: proxy2.id } as never)).rejects.toMatchObject({ statusCode: 400 })
    })

    it('通知配置掩码与更新保留、类型切换配置校验、options 枚举', async () => {
        const created = await service.create('user-1', {
            name: '通知',
            type: 'notification',
            config: {
                type: 'WPush',
                config: { WPUSH_APIKEY: 'old-key', DISCORD_WEBHOOK: 'https://discord.com/api/webhooks/1/token' },
                option: {},
                remoteForwardKey: 'old-forward',
                maxLength: 4096,
            },
            filter: {},
            filterout: {},
        } as never)
        const id = created.id as string
        expect((created.config as { config: Record<string, string> }).config.WPUSH_APIKEY).toBe(HOOK_SECRET_MASK)
        expect((created.config as { config: Record<string, string> }).config.DISCORD_WEBHOOK).toBe(HOOK_SECRET_MASK)
        expect((created.config as { remoteForwardKey: string }).remoteForwardKey).toBe(HOOK_SECRET_MASK)

        const updated = await service.update('user-1', id, {
            config: {
                type: 'WPush',
                config: { WPUSH_APIKEY: '', DISCORD_WEBHOOK: HOOK_SECRET_MASK },
                option: {},
                maxLength: 4096,
            },
        } as never)
        expect((updated.config as { config: Record<string, string> }).config.WPUSH_APIKEY).toBe(HOOK_SECRET_MASK)
        const saved = await ds.getRepository(Hook).findOneByOrFail({ id })
        expect((saved.config.config as Record<string, string>).WPUSH_APIKEY).toBe('old-key')
        expect((saved.config.config as Record<string, string>).DISCORD_WEBHOOK).toBe('https://discord.com/api/webhooks/1/token')
        expect(saved.config.remoteForwardKey).toBe('old-forward')

        await expect(service.update('user-1', id, {
            type: 'webhook',
            config: { url: 'not-a-url' },
        } as never)).rejects.toMatchObject({ statusCode: 400 })

        const options = service.options()
        expect(options.hookTypes).toContain('webhook')
        expect(Array.isArray(options.pushTypes)).toBe(true)
        expect(options.webhookMethods).toContain('PATCH')
        expect(options.aiActions).toEqual(['summary', 'generateCategory'])
    })
})
