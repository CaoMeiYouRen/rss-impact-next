import { consola, type LogLevel } from 'consola'

/**
 * 统一日志实例配置
 *
 * 级别说明：
 * - fatal: 导致服务终止的严重错误 (0)
 * - error: 错误异常，但服务可继续 (0)
 * - warn: 警告信息，需要关注但不影响运行 (1)
 * - log: 一般信息输出 (2)
 * - info: 关键业务流程信息 (3)
 * - success: 操作成功确认 (3)
 * - debug: 调试信息，仅开发环境 (4)
 * - trace: 详细追踪信息，仅开发环境 (5)
 */
export const logger = consola.withTag('rss-impact')

// 根据环境配置日志级别
const LOG_LEVEL_INFO: LogLevel = 3
const LOG_LEVEL_DEBUG: LogLevel = 4

if (process.env.NODE_ENV === 'production') {
    logger.level = LOG_LEVEL_INFO
} else {
    logger.level = LOG_LEVEL_DEBUG
}

export default logger
