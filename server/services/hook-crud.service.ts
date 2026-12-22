/**
 * Hook CRUD 服务（用户隔离、关联归属校验、配置密钥掩码/保留）
 */
import { In, Like, type DataSource } from 'typeorm'
import type { z } from 'zod'
import { maskHookSecrets, mergeHookSecrets } from './hook-secret'
import { getDataSource } from '@/server/database'
import { Hook } from '@/server/entities/hook.entity'
import { Feed } from '@/server/entities/feed.entity'
import { ProxyConfig } from '@/server/entities/proxy-config.entity'
import { parseHookConfig, PUSH_TYPE_OPTIONS, type createHookSchema, type updateHookSchema } from '@/server/schemas/hooks'
import { Errors } from '@/server/utils/errors'
import {
    AI_ACTIONS,
    AI_CONTENT_TYPES,
    AI_RESPONSE_FORMATS,
    BIT_TORRENT_TYPES,
    HOOK_TYPES,
    WEBHOOK_METHODS,
} from '@/lib/hooks/constants'

type CreateHookInput = z.infer<typeof createHookSchema>
type UpdateHookInput = z.infer<typeof updateHookSchema>

export interface HookFeedSummary {
    id: string
    title: string
    url: string
}

function toFeedSummary(feed: Feed): HookFeedSummary {
    return { id: feed.id, title: feed.title, url: feed.url }
}

export function serializeHookSummary(hook: Hook): Record<string, unknown> {
    return {
        id: hook.id,
        name: hook.name,
        type: hook.type,
        isReversed: hook.isReversed,
        proxyConfigId: hook.proxyConfigId ?? null,
        feeds: (hook.feeds ?? []).map(toFeedSummary),
        createdAt: hook.createdAt,
        updatedAt: hook.updatedAt,
    }
}

export function serializeHookDetail(hook: Hook): Record<string, unknown> {
    return {
        id: hook.id,
        userId: hook.userId,
        name: hook.name,
        type: hook.type,
        config: maskHookSecrets(hook.type, hook.config),
        filter: hook.filter,
        filterout: hook.filterout,
        isReversed: hook.isReversed,
        proxyConfigId: hook.proxyConfigId ?? null,
        feeds: (hook.feeds ?? []).map(toFeedSummary),
        createdAt: hook.createdAt,
        updatedAt: hook.updatedAt,
    }
}

export class HookCrudService {
    constructor(private readonly dataSource?: DataSource) {}

    private async getSource(): Promise<DataSource> {
        return this.dataSource ?? getDataSource()
    }

    async listByUser(userId: string, query: {
        page: number
        limit: number
        type?: string
        keyword?: string
        isReversed?: boolean
    }): Promise<{ items: Record<string, unknown>[], total: number, page: number, limit: number, totalPages: number }> {
        const dataSource = await this.getSource()
        const repository = dataSource.getRepository(Hook)
        const where: Record<string, unknown> = { userId }
        if (query.type) {
            where.type = query.type
        }
        if (query.isReversed !== undefined) {
            where.isReversed = query.isReversed
        }
        if (query.keyword) {
            where.name = Like(`%${query.keyword}%`)
        }
        const [hooks, total] = await repository.findAndCount({
            where: where as never,
            relations: { feeds: true },
            order: { updatedAt: 'DESC', createdAt: 'DESC' },
            skip: (query.page - 1) * query.limit,
            take: query.limit,
        })
        return {
            items: hooks.map(serializeHookSummary),
            total,
            page: query.page,
            limit: query.limit,
            totalPages: Math.ceil(total / query.limit),
        }
    }

    async getForUser(userId: string, id: string): Promise<Hook | null> {
        const dataSource = await this.getSource()
        return dataSource.getRepository(Hook).findOne({
            where: { id, userId },
            relations: { feeds: true },
        })
    }

    private async loadOwnedFeeds(userId: string, feedIds: string[]): Promise<Feed[]> {
        const uniqueIds = Array.from(new Set(feedIds))
        if (!uniqueIds.length) {
            return []
        }
        const repository = (await this.getSource()).getRepository(Feed)
        const feeds = await repository.find({ where: { id: In(uniqueIds), userId } })
        if (feeds.length !== uniqueIds.length) {
            throw Errors.badRequest('关联订阅不存在')
        }
        return feeds
    }

    private async assertOwnedProxy(userId: string, proxyConfigId?: string | null): Promise<void> {
        if (!proxyConfigId) {
            return
        }
        const repository = (await this.getSource()).getRepository(ProxyConfig)
        const proxy = await repository.findOneBy({ id: proxyConfigId, userId })
        if (!proxy) {
            throw Errors.badRequest('代理配置不存在')
        }
    }

    async create(userId: string, body: CreateHookInput): Promise<Record<string, unknown>> {
        const dataSource = await this.getSource()
        const repository = dataSource.getRepository(Hook)
        const feeds = await this.loadOwnedFeeds(userId, body.feedIds ?? [])
        await this.assertOwnedProxy(userId, body.proxyConfigId)
        const hook = repository.create({
            userId,
            name: body.name,
            type: body.type,
            config: body.config as Record<string, unknown>,
            filter: body.filter,
            filterout: body.filterout,
            isReversed: body.isReversed ?? false,
            proxyConfigId: body.proxyConfigId ?? null,
        })
        hook.feeds = feeds
        const saved = await repository.save(hook)
        return serializeHookDetail(saved)
    }

    async update(userId: string, id: string, body: UpdateHookInput): Promise<Record<string, unknown>> {
        const dataSource = await this.getSource()
        const repository = dataSource.getRepository(Hook)
        const hook = await this.getForUser(userId, id)
        if (!hook) {
            throw Errors.notFound('Hook')
        }
        const resolvedType = body.type ?? hook.type
        if (body.feedIds !== undefined) {
            hook.feeds = await this.loadOwnedFeeds(userId, body.feedIds)
        }
        if (body.proxyConfigId !== undefined) {
            await this.assertOwnedProxy(userId, body.proxyConfigId)
        }
        if (body.type !== undefined) {
            hook.type = resolvedType
        }
        if (body.config !== undefined) {
            const merged = mergeHookSecrets(resolvedType, body.config, hook.config)
            const parsed = parseHookConfig(resolvedType, merged)
            if (!parsed.success) {
                const message = parsed.error.issues.map((issue) => `${issue.path.join('.') || 'config'}: ${issue.message}`).join('; ')
                throw Errors.validation('config', message)
            }
            hook.config = parsed.data as Record<string, unknown>
        }
        if (body.name !== undefined) {
            hook.name = body.name
        }
        if (body.filter !== undefined) {
            hook.filter = body.filter
        }
        if (body.filterout !== undefined) {
            hook.filterout = body.filterout
        }
        if (body.isReversed !== undefined) {
            hook.isReversed = body.isReversed
        }
        if (body.proxyConfigId !== undefined) {
            hook.proxyConfigId = body.proxyConfigId
        }
        const saved = await repository.save(hook)
        return serializeHookDetail(saved)
    }

    async delete(userId: string, id: string): Promise<{ id: string }> {
        const dataSource = await this.getSource()
        const repository = dataSource.getRepository(Hook)
        const hook = await repository.findOneBy({ id, userId })
        if (!hook) {
            throw Errors.notFound('Hook')
        }
        await repository.delete(hook.id)
        return { id: hook.id }
    }

    options(): Record<string, unknown> {
        return {
            hookTypes: [...HOOK_TYPES],
            pushTypes: PUSH_TYPE_OPTIONS,
            webhookMethods: [...WEBHOOK_METHODS],
            aiActions: [...AI_ACTIONS],
            aiContentTypes: [...AI_CONTENT_TYPES],
            aiResponseFormats: [...AI_RESPONSE_FORMATS],
            bitTorrentTypes: [...BIT_TORRENT_TYPES],
        }
    }
}
