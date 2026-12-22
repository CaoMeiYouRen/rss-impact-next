/**
 * Hook 执行日志服务（HookLog）
 *
 * 生命周期：执行前落库 status=unknown（含关联文章），执行结束更新 success/fail、
 * statusCode/statusText/data/headers/retryCount。data/headers 写入前统一脱敏并截断 8KB。
 * 仅允许 notification / webhook 两类写入 HookLog（其余 Hook 类型走应用日志）。
 */
import { MoreThanOrEqual, type DataSource } from 'typeorm'
import {
    buildHookErrorLog,
    sanitizeAndTruncateLogValue,
} from './hook-log-sanitize'
import { getDataSource } from '@/server/database'
import { HookLog } from '@/server/entities/hook-log.entity'
import type { Article } from '@/server/entities/article.entity'
import { HOOK_LOG_TYPES } from '@/lib/hooks/constants'
import type { HookLogStatus, HookLogType } from '@/lib/hooks/types'
import { sanitizeLogText } from '@/server/utils/log-sanitize'

export interface StartHookLogInput {
    userId: string
    hookId?: string | null
    feedId?: string | null
    type: HookLogType
    articles?: Pick<Article, 'id'>[] | null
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

    /** 执行前创建 unknown 日志（保留进程中途崩溃的排查线索） */
    async startLog(input: StartHookLogInput): Promise<HookLog> {
        this.assertLoggableType(input.type)
        const dataSource = await this.getSource()
        const repository = dataSource.getRepository(HookLog)
        const log = repository.create({
            userId: input.userId,
            hookId: input.hookId ?? null,
            feedId: input.feedId ?? null,
            type: input.type,
            status: 'unknown',
            retryCount: input.retryCount ?? 0,
            ...(input.articles?.length
                ? { articles: input.articles.map((article) => ({ id: article.id }) as Article) }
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
            patch.headers = sanitizeAndTruncateLogValue(update.headers) as Record<string, unknown> | null
        }
        if (update.retryCount !== undefined) {
            patch.retryCount = update.retryCount
        }
        await repository.update({ id }, patch as never)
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
        return repository.findOne({
            where: { id, userId },
            relations: { articles: true },
        })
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
