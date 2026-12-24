/**
 * 每日计数统计服务
 *
 * - 按服务器本地时区（`TZ`）的自然日聚合 article/resource/webhookLog/feed/category/hook/
 *   customQuery/proxyConfig/user 计数（对齐旧版 `dailyCountByDate`）
 * - 幂等：同一天重复统计取各字段最大值；全 0 跳过
 * - 支持最近 N 天重算与管理端分页/日期范围查询
 */
import { Between, LessThanOrEqual, MoreThanOrEqual, type DataSource, type FindOptionsWhere } from 'typeorm'
import { getDataSource } from '@/server/database'
import { Article } from '@/server/entities/article.entity'
import { Category } from '@/server/entities/category.entity'
import { CustomQuery } from '@/server/entities/custom-query.entity'
import { DailyCount } from '@/server/entities/daily-count.entity'
import { Feed } from '@/server/entities/feed.entity'
import { Hook } from '@/server/entities/hook.entity'
import { HookLog } from '@/server/entities/hook-log.entity'
import { ProxyConfig } from '@/server/entities/proxy-config.entity'
import { Resource } from '@/server/entities/resource.entity'
import { User } from '@/server/entities/user.entity'
import { Errors } from '@/server/utils/errors'
import { withProcessLock } from '@/server/utils/process-lock'

export const DAILY_COUNT_MAX_DAYS = 365
const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/u

export interface DailyCountValues {
    articleCount: number
    resourceCount: number
    webhookLogCount: number
    feedCount: number
    categoryCount: number
    hookCount: number
    customQueryCount: number
    proxyConfigCount: number
    userCount: number
}

export type DailyCountAction = 'created' | 'updated' | 'unchanged' | 'skipped'

export interface DailyCountUpsertResult {
    date: string
    action: DailyCountAction
    values: DailyCountValues
}

export interface DailyCountRecountResult {
    dayNum: number
    created: number
    updated: number
    unchanged: number
    skipped: number
    results: DailyCountUpsertResult[]
}

export interface DailyCountListQuery {
    page: number
    limit: number
    startDate?: string
    endDate?: string
}

const VALUE_FIELDS: (keyof DailyCountValues)[] = [
    'articleCount',
    'resourceCount',
    'webhookLogCount',
    'feedCount',
    'categoryCount',
    'hookCount',
    'customQueryCount',
    'proxyConfigCount',
    'userCount',
]

export function formatDateOnly(date: Date): string {
    const year = String(date.getFullYear()).padStart(4, '0')
    const month = String(date.getMonth() + 1).padStart(2, '0')
    const day = String(date.getDate()).padStart(2, '0')
    return `${year}-${month}-${day}`
}

/** 解析 YYYY-MM-DD 为服务器本地时区当日 00:00:00.000 */
export function parseDateOnly(value: string): Date {
    const match = DATE_ONLY_PATTERN.exec(value.trim())
    if (!match) {
        throw Errors.badRequest('日期格式无效')
    }
    const year = Number(match[1])
    const month = Number(match[2])
    const day = Number(match[3])
    const date = new Date(year, month - 1, day, 0, 0, 0, 0)
    if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
        throw Errors.badRequest('日期格式无效')
    }
    return date
}

/** 某自然日的 [start, end] 闭区间与日期字符串 */
export function resolveDayRange(date: Date): { start: Date, end: Date, date: string } {
    const start = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0)
    const end = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999)
    return { start, end, date: formatDateOnly(start) }
}

export class DailyCountService {
    constructor(
        private readonly dataSource?: DataSource,
        private readonly now: () => Date = () => new Date(),
    ) {}

    private async getSource(): Promise<DataSource> {
        return this.dataSource ?? getDataSource()
    }

    /**
     * 用户表由 Better-Auth（Kysely）写入，SQLite 下 `created_at` 为 ISO（含 `T`/`Z`），
     * 与 TypeORM 写入的 `YYYY-MM-DD HH:mm:ss` 字符串格式不同，需归一化后再按 UTC 比较。
     */
    private async countUsersForRange(dataSource: DataSource, start: Date, end: Date): Promise<number> {
        const driverType = String(dataSource.options.type)
        if (driverType.includes('sqlite')) {
            const rows = await dataSource.query<{ count: number }[]>(
                'SELECT COUNT(*) AS count FROM "user" WHERE datetime(created_at) BETWEEN datetime(?) AND datetime(?)',
                [start.toISOString(), end.toISOString()],
            )
            return Number(rows[0]?.count ?? 0)
        }
        return dataSource.getRepository(User).count({ where: { createdAt: Between(start, end) } })
    }

    async countForDate(dateInput: string | Date): Promise<DailyCountValues> {
        const date = typeof dateInput === 'string' ? parseDateOnly(dateInput) : dateInput
        const { start, end } = resolveDayRange(date)
        const dataSource = await this.getSource()
        const where = { createdAt: Between(start, end) }
        const [articleCount, resourceCount, webhookLogCount, feedCount, categoryCount, hookCount, customQueryCount, proxyConfigCount, userCount] = await Promise.all([
            dataSource.getRepository(Article).count({ where }),
            dataSource.getRepository(Resource).count({ where }),
            dataSource.getRepository(HookLog).count({ where }),
            dataSource.getRepository(Feed).count({ where }),
            dataSource.getRepository(Category).count({ where }),
            dataSource.getRepository(Hook).count({ where }),
            dataSource.getRepository(CustomQuery).count({ where }),
            dataSource.getRepository(ProxyConfig).count({ where }),
            this.countUsersForRange(dataSource, start, end),
        ])
        return {
            articleCount,
            resourceCount,
            webhookLogCount,
            feedCount,
            categoryCount,
            hookCount,
            customQueryCount,
            proxyConfigCount,
            userCount,
        }
    }

    /** 统计并幂等写入某一天：已存在则逐字段取最大值，全 0 跳过（进程内按日期串行） */
    async upsertForDate(dateInput: string | Date): Promise<DailyCountUpsertResult> {
        const date = typeof dateInput === 'string' ? parseDateOnly(dateInput) : dateInput
        const { start, date: dateString } = resolveDayRange(date)
        return withProcessLock(`daily-count:${dateString}`, async () => {
            const values = await this.countForDate(date)
            if (VALUE_FIELDS.every((field) => values[field] === 0)) {
                return { date: dateString, action: 'skipped', values }
            }
            const dataSource = await this.getSource()
            const repository = dataSource.getRepository(DailyCount)
            const existing = await repository.findOne({ where: { date: dateString } })
            if (!existing) {
                await repository.save(repository.create({
                    date: dateString,
                    rawDate: start,
                    ...values,
                }))
                return { date: dateString, action: 'created', values }
            }
            const merged = Object.fromEntries(
                VALUE_FIELDS.map((field) => [field, Math.max(existing[field] ?? 0, values[field])]),
            ) as unknown as DailyCountValues
            const changed = !existing.rawDate || VALUE_FIELDS.some((field) => merged[field] !== (existing[field] ?? 0))
            if (!changed) {
                return { date: dateString, action: 'unchanged', values: merged }
            }
            Object.assign(existing, merged, { rawDate: start })
            await repository.save(existing)
            return { date: dateString, action: 'updated', values: merged }
        })
    }

    /** 重新统计最近 dayNum 天（含今天，按本地自然日，从最早到最新） */
    async recount(dayNum: number, options: { today?: Date } = {}): Promise<DailyCountRecountResult> {
        if (!Number.isInteger(dayNum) || dayNum < 1 || dayNum > DAILY_COUNT_MAX_DAYS) {
            throw Errors.badRequest('重新统计天数必须在 1-365 之间')
        }
        const today = options.today ?? this.now()
        const base = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 0, 0, 0, 0)
        const results: DailyCountUpsertResult[] = []
        for (let offset = dayNum - 1; offset >= 0; offset -= 1) {
            const target = new Date(base.getFullYear(), base.getMonth(), base.getDate() - offset)
            results.push(await this.upsertForDate(target))
        }
        const countAction = (action: DailyCountAction): number => results.filter((item) => item.action === action).length
        return {
            dayNum,
            created: countAction('created'),
            updated: countAction('updated'),
            unchanged: countAction('unchanged'),
            skipped: countAction('skipped'),
            results,
        }
    }

    async list(query: DailyCountListQuery): Promise<{
        items: DailyCount[]
        total: number
        page: number
        limit: number
        totalPages: number
    }> {
        const dataSource = await this.getSource()
        const repository = dataSource.getRepository(DailyCount)
        let where: FindOptionsWhere<DailyCount> | undefined
        if (query.startDate) {
            parseDateOnly(query.startDate)
        }
        if (query.endDate) {
            parseDateOnly(query.endDate)
        }
        if (query.startDate && query.endDate) {
            if (query.startDate > query.endDate) {
                throw Errors.badRequest('开始日期不能晚于结束日期')
            }
            where = { date: Between(query.startDate, query.endDate) }
        } else if (query.startDate) {
            where = { date: MoreThanOrEqual(query.startDate) }
        } else if (query.endDate) {
            where = { date: LessThanOrEqual(query.endDate) }
        }
        const [items, total] = await repository.findAndCount({
            where,
            order: { date: 'DESC' },
            skip: (query.page - 1) * query.limit,
            take: query.limit,
        })
        return {
            items,
            total,
            page: query.page,
            limit: query.limit,
            totalPages: Math.ceil(total / query.limit),
        }
    }
}
