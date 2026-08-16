/**
 * 指数退避重试工具（对齐旧版 retryBackoff 语义）
 */

export interface RetryBackoffConfig {
    /** 最大重试次数（不含首次执行） */
    maxRetries?: number
    /** 初始重试间隔（毫秒） */
    initialInterval?: number
    /** 最大重试间隔（毫秒），达到后不再继续重试 */
    maxInterval?: number
    /** 是否继续重试，返回 true 继续（默认恒继续） */
    shouldRetry?: (error: unknown) => boolean | Promise<boolean>
}

function sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * 指数退避重试：每次失败后按 2 的指数次方延后等待
 *
 * @throws 重试耗尽（达到 maxRetries 或间隔超过 maxInterval）时抛出包装错误（附加原始错误信息）
 */
export async function retryBackoff<T>(cb: () => T | Promise<T>, config: RetryBackoffConfig = {}): Promise<T> {
    const { maxRetries = 3, initialInterval = 1000, maxInterval = 60 * 1000, shouldRetry = () => true } = config
    let currentRetries = 0
    for (;;) {
        try {
            return await cb()
        } catch (error) {
            if (!await shouldRetry(error)) {
                throw error
            }
            currentRetries++
            const causeMessage = error instanceof Error ? `：${error.message}` : ''
            if (currentRetries > maxRetries) {
                throw new Error(`函数 ${cb.name || 'anonymous'} 重试次数已达到最大重试次数 ${maxRetries} 次！${causeMessage}`, { cause: error })
            }
            const delayed = Math.max(10, initialInterval) * 2 ** currentRetries
            if (delayed >= maxInterval) {
                throw new Error(`函数 ${cb.name || 'anonymous'} 重试间隔已达到上限 ${maxInterval} 毫秒！${causeMessage}`, { cause: error })
            }
            await sleep(delayed)
        }
    }
}
