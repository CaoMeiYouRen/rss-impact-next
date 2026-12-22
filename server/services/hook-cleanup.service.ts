/**
 * Hook 日志保留清理服务（hook-retention 任务）
 *
 * 按 LOG_SAVE_DAYS（默认 30 天）删除过期 HookLog；清理操作幂等，
 * 多实例部署下重复执行结果一致（单实例假设见文档）。
 * Resource 记录与下载孤儿文件清理由 2D 在资源服务中接入。
 */
import { LessThan, type DataSource } from 'typeorm'
import { getDataSource } from '@/server/database'
import { HookLog } from '@/server/entities/hook-log.entity'

export interface HookCleanupResult {
    logSaveDays: number
    cutoff: string
    deletedLogs: number
}

export function resolveLogSaveDays(env: NodeJS.ProcessEnv = process.env): number {
    const parsed = Number(env.LOG_SAVE_DAYS)
    return Number.isFinite(parsed) && parsed > 0 ? Math.trunc(parsed) : 30
}

export class HookCleanupService {
    constructor(private readonly dataSource?: DataSource) {}

    private async getSource(): Promise<DataSource> {
        return this.dataSource ?? getDataSource()
    }

    /** 删除早于 LOG_SAVE_DAYS 天的 HookLog，重复执行幂等 */
    async cleanupHookLogs(now: Date = new Date()): Promise<HookCleanupResult> {
        const logSaveDays = resolveLogSaveDays()
        const cutoffDate = new Date(now.getTime() - logSaveDays * 24 * 60 * 60 * 1000)
        const dataSource = await this.getSource()
        const repository = dataSource.getRepository(HookLog)
        const result = await repository.delete({
            createdAt: LessThan(cutoffDate),
        })
        return {
            logSaveDays,
            cutoff: cutoffDate.toISOString(),
            deletedLogs: result.affected ?? 0,
        }
    }

    /** 任务入口（2D 可扩展 Resource 清理） */
    async run(now: Date = new Date()): Promise<HookCleanupResult> {
        return this.cleanupHookLogs(now)
    }
}
