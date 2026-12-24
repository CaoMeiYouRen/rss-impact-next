/**
 * 管理端系统服务（仅 admin 可调用）
 *
 * - 系统信息脱敏：仅返回运行时与数据库基础指标，不返回环境变量、连接串凭据、数据库路径
 * - SQLite VACUUM 仅在 DATABASE_TYPE=sqlite 时允许
 * - 空订阅清理：禁用未关联任何 Hook / 自定义查询（含分类/全量范围）的已启用订阅，不删除数据
 */
import fs from 'node:fs'
import os from 'node:os'
import type { DataSource } from 'typeorm'
import { getDataSource } from '@/server/database'
import { CustomQuery } from '@/server/entities/custom-query.entity'
import { Feed } from '@/server/entities/feed.entity'
import { logAdminAudit } from '@/server/utils/admin-audit'
import { Errors } from '@/server/utils/errors'
import { logger } from '@/server/utils/logger'
import { sanitizeLogText } from '@/server/utils/log-sanitize'
import { withProcessLock } from '@/server/utils/process-lock'
import { formatDataSize } from '@/lib/utils/bytes'

export interface SystemRuntimeInfo {
    nodeVersion: string
    platform: string
    arch: string
    type: string
    release: string
    hostname: string
    cpuCount: number
    totalMemory: number
    freeMemory: number
    processUptimeSeconds: number
    osUptimeSeconds: number
}

export interface SystemDatabaseInfo {
    type: string
    sizeBytes: number | null
    sizeFormat: string | null
    tableCount: number | null
    indexCount: number | null
}

export interface SystemInfo {
    runtime: SystemRuntimeInfo
    database: SystemDatabaseInfo
}

export interface DisableEmptyFeedsResult {
    totalEnabled: number
    disabledCount: number
    skippedCount: number
    disabledFeedIds: string[]
}

function toCount(value: unknown): number | null {
    const parsed = Number((value as { count?: unknown } | undefined)?.count ?? value)
    return Number.isFinite(parsed) ? parsed : null
}

export class SystemService {
    constructor(
        private readonly dataSource?: DataSource,
        private readonly env: NodeJS.ProcessEnv = process.env,
    ) {}

    private async getSource(): Promise<DataSource> {
        return this.dataSource ?? getDataSource()
    }

    resolveDatabaseType(): string {
        return (this.env.DATABASE_TYPE ?? 'sqlite').trim().toLowerCase() || 'sqlite'
    }

    async getSystemInfo(): Promise<SystemInfo> {
        const dataSource = await this.getSource()
        const runtime: SystemRuntimeInfo = {
            nodeVersion: process.version,
            platform: os.platform(),
            arch: os.arch(),
            type: os.type(),
            release: os.release(),
            hostname: os.hostname(),
            cpuCount: os.cpus().length,
            totalMemory: os.totalmem(),
            freeMemory: os.freemem(),
            processUptimeSeconds: Math.round(process.uptime()),
            osUptimeSeconds: Math.round(os.uptime()),
        }
        const dbType = this.resolveDatabaseType()
        const database: SystemDatabaseInfo = {
            type: dbType,
            sizeBytes: null,
            sizeFormat: null,
            tableCount: null,
            indexCount: null,
        }
        try {
            if (dbType === 'sqlite') {
                const dbPath = this.env.DB_PATH ?? '.data/rss-impact.db'
                if (fs.existsSync(dbPath)) {
                    database.sizeBytes = fs.statSync(dbPath).size
                    database.sizeFormat = formatDataSize(database.sizeBytes)
                }
                const tableRows = await dataSource.query<{ count: number }[]>('SELECT COUNT(*) AS count FROM sqlite_master WHERE type = ?', ['table'])
                const indexRows = await dataSource.query<{ count: number }[]>('SELECT COUNT(*) AS count FROM sqlite_master WHERE type = ?', ['index'])
                database.tableCount = toCount(tableRows[0])
                database.indexCount = toCount(indexRows[0])
            } else if (dbType === 'mysql') {
                const databaseName = this.env.DB_NAME ?? 'rss_impact'
                const tableRows = await dataSource.query<{ count: number }[]>('SELECT COUNT(*) AS count FROM information_schema.TABLES WHERE table_schema = ?', [databaseName])
                const indexRows = await dataSource.query<{ count: number }[]>('SELECT COUNT(DISTINCT index_name) AS count FROM information_schema.STATISTICS WHERE table_schema = ?', [databaseName])
                const sizeRows = await dataSource.query<{ size: number | string | null }[]>('SELECT SUM(data_length + index_length) AS size FROM information_schema.TABLES WHERE table_schema = ?', [databaseName])
                database.tableCount = toCount(tableRows[0])
                database.indexCount = toCount(indexRows[0])
                const size = Number(sizeRows[0]?.size ?? 0)
                if (Number.isFinite(size) && size >= 0) {
                    database.sizeBytes = size
                    database.sizeFormat = formatDataSize(Math.trunc(size))
                }
            } else if (dbType === 'postgres') {
                const databaseName = this.env.DB_NAME ?? 'rss_impact'
                const sizeRows = await dataSource.query<{ size: number | string | null }[]>('SELECT pg_database_size($1) AS size', [databaseName])
                const tableRows = await dataSource.query<{ count: number }[]>('SELECT COUNT(*) AS count FROM information_schema.tables WHERE table_schema = \'public\'')
                const indexRows = await dataSource.query<{ count: number }[]>('SELECT COUNT(*) AS count FROM pg_indexes WHERE schemaname = \'public\'')
                const size = Number(sizeRows[0]?.size ?? 0)
                if (Number.isFinite(size) && size >= 0) {
                    database.sizeBytes = size
                    database.sizeFormat = formatDataSize(Math.trunc(size))
                }
                database.tableCount = toCount(tableRows[0])
                database.indexCount = toCount(indexRows[0])
            }
        } catch (error) {
            logger.warn('[admin] 读取数据库信息失败', {
                type: dbType,
                error: sanitizeLogText(error instanceof Error ? error.message : String(error), 200),
            })
        }
        return { runtime, database }
    }

    async vacuumSqlite(actorId: string): Promise<{ vacuumed: true }> {
        if (this.resolveDatabaseType() !== 'sqlite') {
            throw Errors.badRequest('仅 SQLite 数据库支持 VACUUM')
        }
        const dataSource = await this.getSource()
        await dataSource.query('VACUUM')
        logger.info('[admin] SQLite VACUUM 已执行')
        logAdminAudit({
            action: 'system.sqlite-vacuum',
            actorId,
            details: { databaseType: 'sqlite' },
        })
        return { vacuumed: true }
    }

    async disableEmptyFeeds(actorId: string): Promise<DisableEmptyFeedsResult> {
        return withProcessLock('admin:empty-feeds', () => this.runDisableEmptyFeeds(actorId))
    }

    private async runDisableEmptyFeeds(actorId: string): Promise<DisableEmptyFeedsResult> {
        const dataSource = await this.getSource()
        const feedRepository = dataSource.getRepository(Feed)
        const feeds = await feedRepository.find({
            where: { isEnabled: true },
            relations: { hooks: true, customQueries: true, category: { customQueries: true } },
        })
        if (feeds.length === 0) {
            logAdminAudit({
                action: 'system.disable-empty-feeds',
                actorId,
                details: { totalEnabled: 0, disabledCount: 0, skippedCount: 0 },
            })
            return { totalEnabled: 0, disabledCount: 0, skippedCount: 0, disabledFeedIds: [] }
        }
        const allScopeQueries = await dataSource.getRepository(CustomQuery).find({ where: { scope: 'all' } })
        const allScopeUserIds = new Set(allScopeQueries.map((query) => query.userId))
        const toDisable: Feed[] = []
        let skippedCount = 0
        for (const feed of feeds) {
            const ownedHooks = (feed.hooks ?? []).filter((hook) => hook.userId === feed.userId)
            const ownedQueries = (feed.customQueries ?? []).filter((query) => query.userId === feed.userId)
            const ownedCategoryQueries = (feed.category?.customQueries ?? []).filter((query) => query.userId === feed.userId)
            if (ownedHooks.length > 0 || ownedQueries.length > 0 || ownedCategoryQueries.length > 0 || allScopeUserIds.has(feed.userId)) {
                skippedCount += 1
                continue
            }
            feed.isEnabled = false
            toDisable.push(feed)
        }
        if (toDisable.length > 0) {
            await feedRepository.save(toDisable)
        }
        logger.info('[admin] 空订阅清理完成', {
            totalEnabled: feeds.length,
            disabledCount: toDisable.length,
            skippedCount,
        })
        const result: DisableEmptyFeedsResult = {
            totalEnabled: feeds.length,
            disabledCount: toDisable.length,
            skippedCount,
            disabledFeedIds: toDisable.map((feed) => feed.id),
        }
        logAdminAudit({
            action: 'system.disable-empty-feeds',
            actorId,
            details: {
                totalEnabled: result.totalEnabled,
                disabledCount: result.disabledCount,
                skippedCount: result.skippedCount,
            },
        })
        return result
    }
}
