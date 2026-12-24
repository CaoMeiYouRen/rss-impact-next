/**
 * 每日计数任务（daily-count）
 *
 * 每日 01:00 统计前一天的文章/资源/日志/订阅源/分类/Hook/自定义查询/代理/用户计数（幂等）。
 * 手动触发：curl -X POST http://localhost:3000/_tasks/daily-count
 */
import { DailyCountService, formatDateOnly } from '@/server/services/daily-count.service'
import { logger } from '@/server/utils/logger'

export default defineTask({
    meta: {
        name: 'daily-count',
        description: '每日统计前一天的计数',
    },
    async run() {
        const startTime = Date.now()
        const yesterday = new Date()
        yesterday.setDate(yesterday.getDate() - 1)
        const date = formatDateOnly(yesterday)
        const service = new DailyCountService()
        const result = await service.upsertForDate(date)
        logger.withTag('task').success('daily-count 任务完成', {
            date,
            action: result.action,
            duration: `${Date.now() - startTime}ms`,
        })
        return { result }
    },
})
