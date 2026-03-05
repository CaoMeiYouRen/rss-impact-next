import { consola } from 'consola'

/**
 * 统一日志实例配置
 *
 * 级别说明：
 * - fatal: 导致服务终止的严重错误
 * - error: 错误异常，但服务可继续
 * - warn: 警告信息，需要关注但不影响运行
 * - log: 一般信息输出
 * - info: 关键业务流程信息
 * - success: 操作成功确认
 * - debug: 调试信息，仅开发环境
 * - trace: 详细追踪信息，仅开发环境
 */
export const logger = consola.withTag('rss-impact')

// 根据环境配置日志级别
if (process.env.NODE_ENV === 'production') {
    logger.level = 3 // info
} else {
    logger.level = 4 // debug
}

export default logger
