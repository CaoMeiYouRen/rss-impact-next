/**
 * Hook 日志保留清理周期任务（hook-retention）
 *
 * 建议每日 04:00 执行（时区随服务），删除超过 LOG_SAVE_DAYS（默认 30）天的 HookLog。
 * 手动触发：curl -X POST http://localhost:3000/_tasks/hook-retention
 */
import { HookCleanupService } from '@/server/services/hook-cleanup.service'
import { logger } from '@/server/utils/logger'

export default defineTask({
    meta: {
        name: 'hook-retention',
        description: '清理超过 LOG_SAVE_DAYS 的 Hook 日志',
    },
    async run() {
        const startTime = Date.now()
        logger.withTag('task').info('hook-retention 任务开始')
        const cleanup = new HookCleanupService()
        const result = await cleanup.run()
        logger.withTag('task').success('hook-retention 任务完成', {
            duration: `${Date.now() - startTime}ms`,
            result,
        })
        return { result }
    },
})
