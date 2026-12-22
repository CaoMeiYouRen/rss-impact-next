import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { getHookPriority, HookQueues, resolveHookQueueConfig } from './hook-queue'

function createQueues(overrides: Partial<ReturnType<typeof resolveHookQueueConfig>> = {}): HookQueues {
    return new HookQueues({
        hookLimitMax: 1,
        notificationLimitMax: 1,
        downloadLimitMax: 1,
        aiLimitMax: 1,
        bitTorrentLimitMax: 1,
        ...overrides,
    })
}

const ENV_KEYS = [
    'HOOK_LIMIT_MAX',
    'NOTIFICATION_LIMIT_MAX',
    'DOWNLOAD_LIMIT_MAX',
    'AI_LIMIT_MAX',
    'BIT_TORRENT_LIMIT_MAX',
] as const
let savedEnv: Record<string, string | undefined> = {}

beforeEach(() => {
    savedEnv = {}
    for (const key of ENV_KEYS) {
        savedEnv[key] = process.env[key]
        delete process.env[key]
    }
})

afterEach(() => {
    for (const key of ENV_KEYS) {
        const value = savedEnv[key]
        if (value === undefined) {
            delete process.env[key]
        } else {
            process.env[key] = value
        }
    }
})

describe('Hook 队列配置与优先级', () => {
    it('读取环境变量并修正 BitTorrent 独立并发配置', () => {
        expect(resolveHookQueueConfig({})).toEqual({
            hookLimitMax: 10,
            notificationLimitMax: 5,
            downloadLimitMax: 5,
            aiLimitMax: 3,
            bitTorrentLimitMax: 5,
        })
        const custom = resolveHookQueueConfig({
            HOOK_LIMIT_MAX: '20',
            NOTIFICATION_LIMIT_MAX: '8',
            DOWNLOAD_LIMIT_MAX: '4',
            AI_LIMIT_MAX: '7',
            BIT_TORRENT_LIMIT_MAX: '9',
        })
        expect(custom).toEqual({
            hookLimitMax: 20,
            notificationLimitMax: 8,
            downloadLimitMax: 4,
            aiLimitMax: 7,
            bitTorrentLimitMax: 9,
        })
        // 未设置 BIT_TORRENT_LIMIT_MAX 时不再误读 AI_LIMIT_MAX
        expect(resolveHookQueueConfig({ AI_LIMIT_MAX: '7' }).bitTorrentLimitMax).toBe(5)
        expect(resolveHookQueueConfig({ HOOK_LIMIT_MAX: 'abc' }).hookLimitMax).toBe(10)
    })

    it('优先级顺序：regular > notification > webhook > aiSummary > download > bitTorrent', () => {
        const ordered = ['regular', 'notification', 'webhook', 'aiSummary', 'download', 'bitTorrent']
            .map((type) => getHookPriority(type))
        for (let i = 0; i < ordered.length - 1; i++) {
            expect(ordered[i]!).toBeGreaterThan(ordered[i + 1]!)
        }
        expect(getHookPriority('unknown')).toBe(0)
    })

    it('p-queue 按优先级调度等待任务', async () => {
        const queues = createQueues({ hookLimitMax: 1 })
        const order: string[] = []
        let releaseFirst: (() => void) | undefined
        const firstStarted = new Promise<void>((resolve) => {
            void queues.addHook(async () => {
                order.push('first')
                resolve()
                await new Promise<void>((release) => {
                    releaseFirst = release
                })
            }, { priority: 10 })
        })
        await firstStarted
        const low = queues.addHook(() => {
            order.push('low')
            return Promise.resolve()
        }, { priority: 10 })
        const high = queues.addHook(() => {
            order.push('high')
            return Promise.resolve()
        }, { priority: 60 })
        releaseFirst?.()
        await Promise.all([low, high, queues.waitForIdle()])
        expect(order).toEqual(['first', 'high', 'low'])
    })

    it('单任务失败/超时隔离，不影响后续任务', async () => {
        const queues = createQueues({ hookLimitMax: 1 })
        let secondRan = false
        const failing = queues.addHook(() => Promise.reject(new Error('boom')), { priority: 50 })
        const next = queues.addHook(() => {
            secondRan = true
            return Promise.resolve()
        }, { priority: 40 })
        await Promise.all([failing, next])
        await queues.waitForIdle()
        expect(secondRan).toBe(true)

        let afterTimeoutRan = false
        const timedOut = queues.addHook(() => new Promise<void>(() => { /* 永不结束 */ }), {
            priority: 50,
            timeoutMs: 40,
            label: 'timeout-test',
        })
        const afterTimeout = queues.addHook(() => {
            afterTimeoutRan = true
            return Promise.resolve()
        }, { priority: 40 })
        await Promise.all([timedOut, afterTimeout, queues.waitForIdle()])
        expect(afterTimeoutRan).toBe(true)
    })

    it('并发上限生效（主队列与通知子队列独立）', async () => {
        const queues = createQueues({ hookLimitMax: 2, notificationLimitMax: 1 })
        let running = 0
        let maxRunning = 0
        const tasks = Array.from({ length: 4 }, () => queues.addHook(async () => {
            running++
            maxRunning = Math.max(maxRunning, running)
            await new Promise((resolve) => setTimeout(resolve, 20))
            running--
        }))
        await Promise.all([...tasks, queues.waitForIdle()])
        expect(maxRunning).toBe(2)

        let notificationRunning = 0
        let maxNotificationRunning = 0
        const notifications = Array.from({ length: 3 }, () => queues.addNotification(async () => {
            notificationRunning++
            maxNotificationRunning = Math.max(maxNotificationRunning, notificationRunning)
            await new Promise((resolve) => setTimeout(resolve, 15))
            notificationRunning--
        }))
        await Promise.all([...notifications, queues.waitForIdle()])
        expect(maxNotificationRunning).toBe(1)
    })
})
