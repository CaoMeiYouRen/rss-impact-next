/**
 * Hook 日志保留清理服务（hook-retention 任务）
 *
 * 按 LOG_SAVE_DAYS（默认 30 天）删除过期 HookLog；清理操作幂等，
 * 多实例部署下重复执行结果一致（单实例假设见文档）。
 * Resource 记录与下载孤儿文件清理由 2D 在资源服务中接入。
 */
import { LessThan, type DataSource } from 'typeorm'
import { ResourceService } from './resource.service'
import { getDataSource } from '@/server/database'
import { HookLog } from '@/server/entities/hook-log.entity'

export interface HookCleanupResult {
    logSaveDays: number
    cutoff: string
    deletedLogs: number
    resourceSaveDays?: number
    resourceCutoff?: string
    deletedResources?: number
    removedFiles?: number
    skippedFiles?: number
}

export function resolveLogSaveDays(env: NodeJS.ProcessEnv = process.env): number {
    const parsed = Number(env.LOG_SAVE_DAYS)
    return Number.isFinite(parsed) && parsed > 0 ? Math.trunc(parsed) : 30
}

export class HookCleanupService {
    private readonly resourceService: ResourceService

    constructor(private readonly dataSource?: DataSource) {
        this.resourceService = new ResourceService(dataSource)
    }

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

    /** 任务入口：清理过期 HookLog、过期 Resource 记录与下载目录孤儿文件 */
    async run(now: Date = new Date()): Promise<HookCleanupResult> {
        const logs = await this.cleanupHookLogs(now)
        const resources = await this.resourceService.cleanupResources(now)
        return {
            ...logs,
            resourceSaveDays: resources.resourceSaveDays,
            resourceCutoff: resources.cutoff,
            deletedResources: resources.deletedResources,
            removedFiles: resources.removedFiles,
            skippedFiles: resources.skippedFiles,
        }
    }
}
