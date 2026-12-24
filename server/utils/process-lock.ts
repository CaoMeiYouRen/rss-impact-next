/**
 * 进程内串行锁（用于管理端用户写入与日统计幂等 upsert）
 *
 * 单实例部署下避免并发 check-then-act 产生零管理员、重复邮箱或重复日统计行；
 * 多实例部署需共享锁/数据库唯一约束（残余边界已记录在阶段 3 文档，PG/MySQL 归 3C 验证）。
 */
const locks = new Map<string, Promise<unknown>>()

export async function withProcessLock<T>(key: string, task: () => Promise<T>): Promise<T> {
    const previous = locks.get(key) ?? Promise.resolve()
    let release!: () => void
    const current = new Promise<void>((resolve) => {
        release = resolve
    })
    const chained = previous.catch(() => undefined).then(() => current)
    locks.set(key, chained)
    await previous.catch(() => undefined)
    try {
        return await task()
    } finally {
        release()
        if (locks.get(key) === chained) {
            locks.delete(key)
        }
    }
}
