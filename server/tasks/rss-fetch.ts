/**
 * RSS 抓取周期任务（rss-fetch）
 *
 * 每 5 分钟轮询一次，内部按订阅源 cron 频率筛选到期项并并发抓取
 * （对齐旧版 RssCron 语义：每个订阅源按各自频率更新）。
 *
 * 手动触发：curl -X POST http://localhost:3000/_tasks/rss-fetch
 */

import { FeedSchedulerService } from '@/server/services/feed-scheduler.service'
import { logger } from '@/server/utils/logger'

export default defineTask({
    meta: {
        name: 'rss-fetch',
        description: '按订阅源 cron 频率抓取所有到期 RSS',
    },
    async run() {
        const startTime = Date.now()
        logger.withTag('task').info('rss-fetch 任务开始')
        const scheduler = new FeedSchedulerService()
        const stats = await scheduler.fetchAllDue()
        logger.withTag('task').success('rss-fetch 任务完成', {
            duration: `${Date.now() - startTime}ms`,
            result: stats,
        })
        return { result: stats }
    },
})
