/**
 * 每用户订阅源配额与新增串行化（OPML 导入与直接创建共用）
 *
 * - MAX_FEEDS_PER_USER 默认 500；0 表示不限制
 * - 同进程内按用户串行化“计数 + 写入”，降低并发绕过配额的概率；多实例部署需共享锁/网关配额
 */
import { Errors } from '@/server/utils/errors'

export const DEFAULT_MAX_FEEDS_PER_USER = 500

export function resolveMaxFeedsPerUser(env: NodeJS.ProcessEnv = process.env): number {
    const raw = env.MAX_FEEDS_PER_USER?.trim()
    if (!raw) {
        return DEFAULT_MAX_FEEDS_PER_USER
    }
    const parsed = Number(raw)
    return Number.isInteger(parsed) && parsed >= 0 ? parsed : DEFAULT_MAX_FEEDS_PER_USER
}

export function assertFeedQuota(existingCount: number, additional: number, maxFeedsPerUser: number): void {
    if (maxFeedsPerUser > 0 && existingCount + additional > maxFeedsPerUser) {
        throw Errors.badRequest(`订阅源数量超过上限（最多 ${maxFeedsPerUser} 个）`)
    }
}

const feedQuotaLocks = new Map<string, Promise<unknown>>()

export async function withFeedQuotaLock<T>(userId: string, task: () => Promise<T>): Promise<T> {
    const previous = feedQuotaLocks.get(userId) ?? Promise.resolve()
    let release!: () => void
    const current = new Promise<void>((resolve) => {
        release = resolve
    })
    const chained = previous.catch(() => undefined).then(() => current)
    feedQuotaLocks.set(userId, chained)
    await previous.catch(() => undefined)
    try {
        return await task()
    } finally {
        release()
        if (feedQuotaLocks.get(userId) === chained) {
            feedQuotaLocks.delete(userId)
        }
    }
}
