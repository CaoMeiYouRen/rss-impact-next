import { logger } from '@/server/utils/logger'

/**
 * Ping 健康检查任务
 *
 * 用途：
 * - 验证任务调度系统正常运行
 * - 定期输出心跳日志，便于监控
 * - 可扩展为服务健康探测
 */
export default defineTask({
    meta: {
        name: 'ping',
        description: '每分钟执行一次的健康检查任务',
    },
    run() {
        const startTime = Date.now()

        logger.withTag('task').info('Ping task started')

        // 模拟简单检查逻辑
        const result = {
            timestamp: new Date().toISOString(),
            status: 'ok',
            uptime: process.uptime(),
            memory: process.memoryUsage(),
        }

        logger.withTag('task').success('Ping task completed', {
            duration: `${Date.now() - startTime}ms`,
            result: {
                status: result.status,
                uptime: `${Math.floor(result.uptime)}s`,
            },
        })

        return { result }
    },
})
