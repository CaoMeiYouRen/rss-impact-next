import { logger } from './logger'

/**
 * 任务执行状态
 */
export interface TaskExecution {
    id: string
    taskName: string
    status: 'pending' | 'running' | 'success' | 'failed'
    startedAt: Date
    completedAt?: Date
    duration?: number
    error?: string
    retryCount?: number
    metadata?: Record<string, unknown>
}

/**
 * 任务执行选项
 */
export interface RunTaskOptions {
    maxRetries?: number
    retryDelay?: number
}

/**
 * 任务执行包装器
 * 统一处理错误、日志与重试逻辑
 */
export async function runTaskWithRetry<T>(
    taskName: string,
    handler: () => Promise<T>,
    options: RunTaskOptions = {},
): Promise<T> {
    const { maxRetries = 3, retryDelay = 1000 } = options
    let retryCount = 0

    while (retryCount <= maxRetries) {
        try {
            const startTime = Date.now()
            logger.withTag('task').info(`${taskName} started (attempt ${retryCount + 1})`)

            const result = await handler()

            const duration = Date.now() - startTime
            logger.withTag('task').success(`${taskName} completed in ${duration}ms`)

            return result
        } catch (error) {
            retryCount++

            if (retryCount > maxRetries) {
                logger.withTag('task').error(`${taskName} failed after ${maxRetries} retries`, {
                    error: error instanceof Error ? error.message : String(error),
                })
                throw error
            }

            const delay = retryDelay * (2 ** (retryCount - 1)) // 指数退避
            logger.withTag('task').warn(`${taskName} failed, retrying in ${delay}ms`, {
                attempt: retryCount,
                error: error instanceof Error ? error.message : String(error),
            })

            await new Promise((resolve) => setTimeout(resolve, delay))
        }
    }

    throw new Error('Task execution failed')
}
