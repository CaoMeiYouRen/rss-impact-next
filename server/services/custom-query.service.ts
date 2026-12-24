/**
 * 自定义查询服务：CRUD、关系归属校验、公开 key 授权、有界候选集解析与三格式输出
 */
import { randomUUID, timingSafeEqual } from 'node:crypto'
import { In, Like, MoreThanOrEqual, type DataSource } from 'typeorm'
import type { z } from 'zod'
import { customQueryCache, type CustomQueryCache } from './custom-query-cache'
import { getDataSource } from '@/server/database'
import { CustomQuery } from '@/server/entities/custom-query.entity'
import { Category } from '@/server/entities/category.entity'
import { Feed } from '@/server/entities/feed.entity'
import { Article } from '@/server/entities/article.entity'
import { Errors, AppError } from '@/server/utils/errors'
import { filterArticles } from '@/lib/hooks/filter'
import { articleToDataItem, type CustomQueryData } from '@/lib/custom-query/data-item'
import { serializeCustomQueryFeed, type SerializedFeed } from '@/lib/custom-query/serializers'
import { CUSTOM_QUERY_KEY_PREFIX } from '@/lib/custom-query/constants'
import type { createCustomQuerySchema, updateCustomQuerySchema } from '@/server/schemas/custom-queries'

type CreateCustomQueryInput = z.infer<typeof createCustomQuerySchema>
type UpdateCustomQueryInput = z.infer<typeof updateCustomQuerySchema>

export interface CustomQueryDetail {
    id: string
    userId: string
    name: string
    scope: string
    format: string
    useAiSummary: boolean
    appendAiSummary: boolean
    key: string | null
    filter: unknown
    filterout: unknown
    categories: { id: string, name: string }[]
    feeds: { id: string, title: string, url: string }[]
    url: string
    createdAt: Date
    updatedAt: Date
}

const CANDIDATE_LIMIT = 1000

export function resolvePublicBaseUrl(env: NodeJS.ProcessEnv = process.env): string {
    const raw = [env.PUBLIC_BASE_URL, env.BETTER_AUTH_URL, env.BASE_URL]
        .find((value) => typeof value === 'string' && value.trim().length > 0) ?? 'http://localhost:3000'
    return raw.replace(/\/+$/u, '')
}

export function buildCustomQueryUrl(query: Pick<CustomQuery, 'id' | 'key'>, env: NodeJS.ProcessEnv = process.env): string {
    const base = resolvePublicBaseUrl(env)
    const key = query.key ?? ''
    return `${base}/api/custom-query/rss/${encodeURIComponent(query.id)}?key=${encodeURIComponent(key)}`
}

function safeKeyEqual(provided: string, expected: string | null | undefined): boolean {
    if (!provided || !expected) {
        return false
    }
    const providedBuffer = Buffer.from(provided, 'utf8')
    const expectedBuffer = Buffer.from(expected, 'utf8')
    if (providedBuffer.length !== expectedBuffer.length) {
        return false
    }
    return timingSafeEqual(providedBuffer, expectedBuffer)
}

function generateKey(): string {
    return `${CUSTOM_QUERY_KEY_PREFIX}:${randomUUID()}`
}

export class CustomQueryService {
    constructor(
        private readonly dataSource?: DataSource,
        private readonly cache: CustomQueryCache = customQueryCache,
    ) {}

    private async getSource(): Promise<DataSource> {
        return this.dataSource ?? getDataSource()
    }

    private serializeDetail(query: CustomQuery): CustomQueryDetail {
        return {
            id: query.id,
            userId: query.userId,
            name: query.name,
            scope: query.scope,
            format: query.format,
            useAiSummary: query.useAiSummary,
            appendAiSummary: query.appendAiSummary,
            key: query.key ?? null,
            filter: query.filter,
            filterout: query.filterout,
            categories: (query.categories ?? []).map((category) => ({ id: category.id, name: category.name })),
            feeds: (query.feeds ?? []).map((feed) => ({ id: feed.id, title: feed.title, url: feed.url })),
            url: buildCustomQueryUrl(query),
            createdAt: query.createdAt,
            updatedAt: query.updatedAt,
        }
    }

    private async loadOwnedCategories(userId: string, ids: string[]): Promise<Category[]> {
        const unique = Array.from(new Set(ids))
        if (!unique.length) {
            return []
        }
        const categories = await (await this.getSource()).getRepository(Category).find({ where: { id: In(unique), userId } })
        if (categories.length !== unique.length) {
            throw Errors.badRequest('分类不存在')
        }
        return categories
    }

    private async loadOwnedFeeds(userId: string, ids: string[]): Promise<Feed[]> {
        const unique = Array.from(new Set(ids))
        if (!unique.length) {
            return []
        }
        const feeds = await (await this.getSource()).getRepository(Feed).find({ where: { id: In(unique), userId } })
        if (feeds.length !== unique.length) {
            throw Errors.badRequest('订阅源不存在')
        }
        return feeds
    }

    private validateScopeRelations(scope: string, categoryIds: string[], feedIds: string[]): void {
        if (scope === 'category' && categoryIds.length === 0) {
            throw Errors.badRequest('查询范围为指定分类时必须选择至少一个分类')
        }
        if (scope === 'feed' && feedIds.length === 0) {
            throw Errors.badRequest('查询范围为指定订阅时必须选择至少一个订阅')
        }
    }

    async listByUser(userId: string, query: {
        page?: number
        limit?: number
        keyword?: string
        format?: string
    } = {}): Promise<{ items: CustomQueryDetail[], total: number, page: number, limit: number, totalPages: number }> {
        const page = Math.max(1, Math.trunc(query.page ?? 1))
        const limit = Math.min(100, Math.max(1, Math.trunc(query.limit ?? 20)))
        const repository = (await this.getSource()).getRepository(CustomQuery)
        const where: Record<string, unknown> = { userId }
        if (query.format) {
            where.format = query.format
        }
        if (query.keyword) {
            where.name = Like(`%${query.keyword}%`)
        }
        const [items, total] = await repository.findAndCount({
            where: where as never,
            relations: { categories: true, feeds: true },
            order: { updatedAt: 'DESC', createdAt: 'DESC' },
            skip: (page - 1) * limit,
            take: limit,
        })
        return {
            items: items.map((item) => this.serializeDetail(item)),
            total,
            page,
            limit,
            totalPages: Math.ceil(total / limit),
        }
    }

    async getForUser(userId: string, id: string): Promise<CustomQueryDetail | null> {
        const query = await (await this.getSource()).getRepository(CustomQuery).findOne({
            where: { id, userId },
            relations: { categories: true, feeds: true },
        })
        return query ? this.serializeDetail(query) : null
    }

    async create(userId: string, body: CreateCustomQueryInput): Promise<CustomQueryDetail> {
        const dataSource = await this.getSource()
        const repository = dataSource.getRepository(CustomQuery)
        const categoryIds = body.categoryIds ?? []
        const feedIds = body.feedIds ?? []
        this.validateScopeRelations(body.scope, categoryIds, feedIds)
        const categories = await this.loadOwnedCategories(userId, categoryIds)
        const feeds = await this.loadOwnedFeeds(userId, feedIds)
        const entity = repository.create({
            userId,
            name: body.name,
            scope: body.scope,
            format: body.format,
            useAiSummary: body.useAiSummary,
            appendAiSummary: body.appendAiSummary,
            key: generateKey(),
            filter: body.filter,
            filterout: body.filterout,
            categories,
            feeds,
        })
        const saved = await repository.save(entity)
        const loaded = await repository.findOneOrFail({
            where: { id: saved.id },
            relations: { categories: true, feeds: true },
        })
        return this.serializeDetail(loaded)
    }

    async update(userId: string, id: string, body: UpdateCustomQueryInput): Promise<CustomQueryDetail> {
        const dataSource = await this.getSource()
        const repository = dataSource.getRepository(CustomQuery)
        const query = await repository.findOne({
            where: { id, userId },
            relations: { categories: true, feeds: true },
        })
        if (!query) {
            throw Errors.notFound('自定义查询')
        }
        const resolvedScope = body.scope ?? query.scope
        const existingCategoryIds = (query.categories ?? []).map((category) => category.id)
        const existingFeedIds = (query.feeds ?? []).map((feed) => feed.id)
        const nextCategoryIds = body.categoryIds ?? existingCategoryIds
        const nextFeedIds = body.feedIds ?? existingFeedIds
        this.validateScopeRelations(resolvedScope, nextCategoryIds, nextFeedIds)
        if (body.categoryIds !== undefined) {
            query.categories = await this.loadOwnedCategories(userId, body.categoryIds)
        }
        if (body.feedIds !== undefined) {
            query.feeds = await this.loadOwnedFeeds(userId, body.feedIds)
        }
        if (body.name !== undefined) {
            query.name = body.name
        }
        if (body.scope !== undefined) {
            query.scope = body.scope
        }
        if (body.format !== undefined) {
            query.format = body.format
        }
        if (body.useAiSummary !== undefined) {
            query.useAiSummary = body.useAiSummary
        }
        if (body.appendAiSummary !== undefined) {
            query.appendAiSummary = body.appendAiSummary
        }
        if (body.filter !== undefined) {
            query.filter = body.filter
        }
        if (body.filterout !== undefined) {
            query.filterout = body.filterout
        }
        const saved = await repository.save(query)
        this.cache.deleteByPrefix(`${id}:`)
        const loaded = await repository.findOneOrFail({
            where: { id: saved.id },
            relations: { categories: true, feeds: true },
        })
        return this.serializeDetail(loaded)
    }

    async delete(userId: string, id: string): Promise<{ id: string }> {
        const repository = (await this.getSource()).getRepository(CustomQuery)
        const query = await repository.findOneBy({ id, userId })
        if (!query) {
            throw Errors.notFound('自定义查询')
        }
        await repository.delete(query.id)
        this.cache.deleteByPrefix(`${id}:`)
        return { id: query.id }
    }

    /** 公开 RSS 路由：校验 key 恒定时间比较、按所有者范围解析候选文章并序列化 */
    async renderPublicFeed(id: string, key: string): Promise<SerializedFeed> {
        if (!id || id.length > 255) {
            throw Errors.badRequest('无效的 Id')
        }
        if (!key) {
            throw new AppError(403, '错误的 key，没有权限访问！', 403)
        }
        const dataSource = await this.getSource()
        const queryRepository = dataSource.getRepository(CustomQuery)
        const query = await queryRepository.findOne({
            where: { id },
            relations: { categories: true, feeds: true },
        })
        if (!query) {
            throw Errors.notFound('自定义查询')
        }
        // 先做 key 校验（含未绑定用户查询），错误信息不可区分，避免泄露绑定状态
        const keyValid = safeKeyEqual(key, query.key)
        if (!query.userId || !keyValid) {
            throw new AppError(403, '错误的 key，没有权限访问！', 403)
        }
        const cacheKey = `${id}:${key}`
        const cached = this.cache.get(cacheKey)
        if (cached) {
            return cached
        }
        const format = (query.format || 'rss2.0')
        const scope = query.scope || 'all'
        const articleRepository = dataSource.getRepository(Article)
        const where: Record<string, unknown> = { userId: query.userId }
        const time = Number(query.filter?.time)
        if (Number.isFinite(time) && time > 0) {
            where.pubDate = MoreThanOrEqual(new Date(Date.now() - time * 1000))
        }
        let feedIds: string[] | null = null
        if (scope === 'feed') {
            const ownedFeeds = (query.feeds ?? []).filter((feed) => feed.userId === query.userId)
            if (!ownedFeeds.length) {
                throw Errors.badRequest('指定订阅时必须要选择订阅！')
            }
            feedIds = ownedFeeds.map((feed) => feed.id)
        } else if (scope === 'category') {
            const ownedCategories = (query.categories ?? []).filter((category) => category.userId === query.userId)
            if (!ownedCategories.length) {
                throw Errors.badRequest('指定分类时必须要选择分类！')
            }
            const ownedFeeds = await dataSource.getRepository(Feed).find({
                where: { userId: query.userId, categoryId: In(ownedCategories.map((category) => category.id)) },
                select: { id: true },
            })
            feedIds = ownedFeeds.map((feed) => feed.id)
            if (!feedIds.length) {
                feedIds = []
            }
        }
        if (feedIds && feedIds.length > 0) {
            where.feedId = In(feedIds)
        } else if (feedIds?.length === 0) {
            // 分类下无订阅：返回空集合，仍需验证 key 与格式
            feedIds = []
        }
        let articles: Article[]
        if (feedIds?.length === 0) {
            articles = []
        } else {
            articles = await articleRepository.find({
                where: where as never,
                order: { pubDate: 'DESC', createdAt: 'DESC' },
                take: CANDIDATE_LIMIT,
            })
        }
        const filteredArticles = filterArticles(articles, {
            filter: query.filter,
            filterout: query.filterout,
        })
        const url = buildCustomQueryUrl(query)
        const data: CustomQueryData = {
            title: query.name,
            link: url,
            feedLink: url,
            description: `自定义查询：${query.name}`,
            subtitle: `自定义查询：${query.name}`,
            author: 'CaoMeiYouRen',
            ttl: 300,
            lastBuildDate: new Date().toUTCString(),
            item: filteredArticles.map((article) => articleToDataItem(article, {
                useAiSummary: query.useAiSummary,
                appendAiSummary: query.appendAiSummary,
            })),
        }
        const serialized = serializeCustomQueryFeed(format, data)
        this.cache.set(cacheKey, serialized)
        return serialized
    }
}
