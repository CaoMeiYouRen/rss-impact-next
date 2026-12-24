/**
 * Hook 执行日志服务（HookLog）
 *
 * 生命周期：执行前落库 status=unknown（含关联文章），执行结束更新 success/fail、
 * statusCode/statusText/data/headers/retryCount。data/headers 写入前统一脱敏并截断 8KB。
 * 仅允许 notification / webhook 两类写入 HookLog（其余 Hook 类型走应用日志）。
 */
import { In, MoreThanOrEqual, type DataSource } from 'typeorm'
import {
    buildHookErrorLog,
    sanitizeAndTruncateLogValue,
} from './hook-log-sanitize'
import { getDataSource } from '@/server/database'
import { HookLog } from '@/server/entities/hook-log.entity'
import { Hook } from '@/server/entities/hook.entity'
import { Feed } from '@/server/entities/feed.entity'
import { Article } from '@/server/entities/article.entity'
import { HOOK_LOG_TYPES } from '@/lib/hooks/constants'
import type { HookLogStatus, HookLogType } from '@/lib/hooks/types'
import { sanitizeLogText } from '@/server/utils/log-sanitize'

export interface StartHookLogInput {
    userId: string
    hookId?: string | null
    feedId?: string | null
    type: HookLogType
    articles?: (Pick<Article, 'id'> & { userId?: string })[] | null
    retryCount?: number
}

export interface CompleteHookLogInput {
    status: Exclude<HookLogStatus, 'unknown'>
    statusCode?: number | null
    statusText?: string | null
    data?: unknown
    headers?: unknown
    retryCount?: number
}

export interface HookLogListQuery {
    page?: number
    limit?: number
    type?: HookLogType
    status?: HookLogStatus
    hookId?: string
    feedId?: string
}

export interface HookLogPage {
    items: HookLog[]
    total: number
    page: number
    limit: number
    totalPages: number
}

export interface HookLogSummary {
    id: string
    type: HookLogType
    status: HookLogStatus
    statusCode: number | null
    statusText: string | null
    retryCount: number
    hookId: string | null
    feedId: string | null
    hook: { id: string, name: string, type: string } | null
    feed: { id: string, title: string, url: string } | null
    articles: { id: string, title: string | null, link: string | null }[]
    createdAt: Date
    updatedAt: Date
}

export interface HookLogSummaryPage {
    items: HookLogSummary[]
    total: number
    page: number
    limit: number
    totalPages: number
}

export class HookLogService {
    constructor(private readonly dataSource?: DataSource) {}

    private async getSource(): Promise<DataSource> {
        return this.dataSource ?? getDataSource()
    }

    private assertLoggableType(type: string): asserts type is HookLogType {
        if (!(HOOK_LOG_TYPES as readonly string[]).includes(type)) {
            throw new Error(`HookLog 仅支持 ${HOOK_LOG_TYPES.join('/')} 类型`)
        }
    }

    /** 执行前创建 unknown 日志（保留进程中途崩溃的排查线索；关联文章仅接受属于该用户的记录） */
    async startLog(input: StartHookLogInput): Promise<HookLog> {
        this.assertLoggableType(input.type)
        const dataSource = await this.getSource()
        const repository = dataSource.getRepository(HookLog)
        let ownedArticles: Pick<Article, 'id'>[] = []
        if (input.articles?.length) {
            const articleIds = Array.from(new Set(input.articles.map((article) => article.id)))
            ownedArticles = await dataSource.getRepository(Article).find({
                where: { id: In(articleIds), userId: input.userId },
                select: { id: true },
            })
        }
        const log = repository.create({
            userId: input.userId,
            hookId: input.hookId ?? null,
            feedId: input.feedId ?? null,
            type: input.type,
            status: 'unknown',
            retryCount: input.retryCount ?? 0,
            ...(ownedArticles.length
                ? { articles: ownedArticles.map((article) => ({ id: article.id }) as Article) }
                : {}),
        })
        return repository.save(log)
    }

    /** 执行结束更新日志状态与脱敏后的响应摘要 */
    async completeLog(logOrId: HookLog | string, update: CompleteHookLogInput): Promise<HookLog | null> {
        const id = typeof logOrId === 'string' ? logOrId : logOrId.id
        const dataSource = await this.getSource()
        const repository = dataSource.getRepository(HookLog)
        const patch: Record<string, unknown> = {
            status: update.status,
        }
        if (update.statusCode !== undefined) {
            patch.statusCode = update.statusCode
        }
        if (update.statusText !== undefined) {
            patch.statusText = update.statusText === null
                ? null
                : sanitizeLogText(update.statusText, 128)
        }
        if (update.data !== undefined) {
            patch.data = sanitizeAndTruncateLogValue(update.data)
        }
        if (update.headers !== undefined) {
            patch.headers = sanitizeAndTruncateLogValue(update.headers)
        }
        if (update.retryCount !== undefined) {
            patch.retryCount = update.retryCount
        }
        await repository.update({ id }, patch)
        return repository.findOneBy({ id })
    }

    /** 记录失败：错误摘要经脱敏/截断，保留状态码与响应头摘要 */
    async failLog(
        logOrId: HookLog | string,
        error: unknown,
        options: {
            statusCode?: number | null
            statusText?: string | null
            headers?: unknown
            retryCount?: number
        } = {},
    ): Promise<HookLog | null> {
        const errorSummary = buildHookErrorLog(error)
        const fallbackStatus = errorSummary.statusCode ?? options.statusCode ?? 500
        const statusText = options.statusText
            ?? (error && typeof error === 'object' && 'response' in error
                ? (error as { response?: { statusText?: string } }).response?.statusText
                : undefined)
            ?? 'Internal Server Error'
        return this.completeLog(logOrId, {
            status: 'fail',
            statusCode: fallbackStatus,
            statusText,
            data: errorSummary,
            headers: options.headers ?? {},
            retryCount: options.retryCount,
        })
    }

    /** 按用户分页查询日志（严格按 userId 隔离，支持类型/状态/Hook/Feed 过滤） */
    async listByUser(userId: string, query: HookLogListQuery = {}): Promise<HookLogPage> {
        const dataSource = await this.getSource()
        const repository = dataSource.getRepository(HookLog)
        const page = Math.max(1, Math.trunc(query.page ?? 1))
        const limit = Math.min(100, Math.max(1, Math.trunc(query.limit ?? 20)))
        const where: Record<string, unknown> = { userId }
        if (query.type) {
            where.type = query.type
        }
        if (query.status) {
            where.status = query.status
        }
        if (query.hookId) {
            where.hookId = query.hookId
        }
        if (query.feedId) {
            where.feedId = query.feedId
        }
        const [items, total] = await repository.findAndCount({
            where: where as never,
            order: { createdAt: 'DESC', id: 'DESC' },
            skip: (page - 1) * limit,
            take: limit,
        })
        return {
            items,
            total,
            page,
            limit,
            totalPages: Math.ceil(total / limit),
        }
    }

    /** 查询用户单条日志详情（含关联文章，严格按 userId 隔离） */
    async getForUser(userId: string, id: string): Promise<HookLog | null> {
        const dataSource = await this.getSource()
        const repository = dataSource.getRepository(HookLog)
        const log = await repository.findOne({
            where: { id, userId },
            relations: { articles: true },
        })
        if (!log) {
            return null
        }
        if (log.articles) {
            log.articles = log.articles.filter((article) => article.userId === userId)
        }
        return log
    }


    /** 列表摘要：不返回 data/headers，仅附关联 Hook/Feed 摘要与文章摘要（严格按 userId 隔离） */
    async listSummariesByUser(userId: string, query: HookLogListQuery = {}): Promise<HookLogSummaryPage> {
        const page = await this.listByUser(userId, query)
        const dataSource = await this.getSource()
        const hookIds = Array.from(new Set(page.items.map((item) => item.hookId).filter((id): id is string => Boolean(id))))
        const feedIds = Array.from(new Set(page.items.map((item) => item.feedId).filter((id): id is string => Boolean(id))))
        const logIds = page.items.map((item) => item.id)
        const [hooks, feeds, articleRows] = await Promise.all([
            hookIds.length
                ? dataSource.getRepository(Hook).find({ where: { id: In(hookIds), userId }, select: { id: true, name: true, type: true } })
                : Promise.resolve([]),
            feedIds.length
                ? dataSource.getRepository(Feed).find({ where: { id: In(feedIds), userId }, select: { id: true, title: true, url: true } })
                : Promise.resolve([]),
            logIds.length
                ? dataSource.getRepository(HookLog).createQueryBuilder('log')
                    .leftJoin('log.articles', 'article')
                    .select('log.id', 'logId')
                    .addSelect('article.id', 'articleId')
                    .addSelect('article.title', 'articleTitle')
                    .addSelect('article.link', 'articleLink')
                    .where('log.id IN (:...ids)', { ids: logIds })
                    .andWhere('article.userId = :userId', { userId })
                    .getRawMany<{ logId: string, articleId: string | null, articleTitle: string | null, articleLink: string | null }>()
                : Promise.resolve([]),
        ])
        const hookMap = new Map(hooks.map((hook) => [hook.id, { id: hook.id, name: hook.name, type: hook.type }]))
        const feedMap = new Map(feeds.map((feed) => [feed.id, { id: feed.id, title: feed.title, url: feed.url }]))
        const articleMap = new Map<string, { id: string, title: string | null, link: string | null }[]>()
        for (const row of articleRows) {
            if (!row.articleId) {
                continue
            }
            const list = articleMap.get(row.logId) ?? []
            list.push({ id: row.articleId, title: row.articleTitle, link: row.articleLink })
            articleMap.set(row.logId, list)
        }
        return {
            items: page.items.map((log) => ({
                id: log.id,
                type: log.type,
                status: log.status,
                statusCode: log.statusCode ?? null,
                statusText: log.statusText ?? null,
                retryCount: log.retryCount,
                hookId: log.hookId ?? null,
                feedId: log.feedId ?? null,
                hook: log.hookId ? hookMap.get(log.hookId) ?? null : null,
                feed: log.feedId ? feedMap.get(log.feedId) ?? null : null,
                articles: articleMap.get(log.id) ?? [],
                createdAt: log.createdAt,
                updatedAt: log.updatedAt,
            })),
            total: page.total,
            page: page.page,
            limit: page.limit,
            totalPages: page.totalPages,
        }
    }

    /** 详情：data/headers 已脱敏截断，附关联 Hook/Feed/文章摘要 */
    async getDetailForUser(userId: string, id: string): Promise<(HookLogSummary & { data: unknown, headers: Record<string, unknown> | null }) | null> {
        const log = await this.getForUser(userId, id)
        if (!log) {
            return null
        }
        const dataSource = await this.getSource()
        const [hook, feed] = await Promise.all([
            log.hookId
                ? dataSource.getRepository(Hook).findOne({ where: { id: log.hookId, userId }, select: { id: true, name: true, type: true } })
                : Promise.resolve(null),
            log.feedId
                ? dataSource.getRepository(Feed).findOne({ where: { id: log.feedId, userId }, select: { id: true, title: true, url: true } })
                : Promise.resolve(null),
        ])
        return {
            id: log.id,
            type: log.type,
            status: log.status,
            statusCode: log.statusCode ?? null,
            statusText: log.statusText ?? null,
            retryCount: log.retryCount,
            hookId: log.hookId ?? null,
            feedId: log.feedId ?? null,
            hook: hook ? { id: hook.id, name: hook.name, type: hook.type } : null,
            feed: feed ? { id: feed.id, title: feed.title, url: feed.url } : null,
            articles: (log.articles ?? []).map((article) => ({
                id: article.id,
                title: article.title ?? null,
                link: article.link ?? null,
            })),
            data: log.data ?? null,
            headers: log.headers ?? null,
            createdAt: log.createdAt,
            updatedAt: log.updatedAt,
        }
    }

    /** 统计指定订阅源在时间窗口内的日志数（反转触发限流） */
    async countRecentByFeed(feedId: string, since: Date): Promise<number> {
        const dataSource = await this.getSource()
        const repository = dataSource.getRepository(HookLog)
        return repository.count({
            where: {
                feedId,
                createdAt: MoreThanOrEqual(since),
            },
        })
    }
}
