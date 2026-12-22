/**
 * Hook 进程内队列（p-queue）与优先级
 *
 * - 并发上限按环境变量读取（默认对齐旧版；BitTorrent 使用独立环境变量）
 * - 优先级：regular > notification > webhook > aiSummary > download > bitTorrent
 * - 单任务超时默认 10 分钟，单任务异常/超时只记录脱敏日志，不影响其他任务
 * - 单实例进程内队列，重启会丢失未完成任务（阶段 2 已知限制）
 */
import PQueue from 'p-queue'
import { logger } from '@/server/utils/logger'
import { sanitizeLogText } from '@/server/utils/log-sanitize'

export interface HookQueueConfig {
    hookLimitMax: number
    notificationLimitMax: number
    downloadLimitMax: number
    aiLimitMax: number
    bitTorrentLimitMax: number
}

export interface HookQueueTaskOptions {
    priority?: number
    timeoutMs?: number
    label?: string
}

export const DEFAULT_HOOK_TASK_TIMEOUT_MS = 10 * 60 * 1000

function parsePositiveInt(value: string | undefined, fallback: number): number {
    if (!value) {
        return fallback
    }
    const parsed = Number(value)
    return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback
}

/** 读取 Hook 队列并发配置（每次调用动态读取，修正旧版 BitTorrent 误读 AI_LIMIT_MAX） */
export function resolveHookQueueConfig(env: NodeJS.ProcessEnv = process.env): HookQueueConfig {
    return {
        hookLimitMax: parsePositiveInt(env.HOOK_LIMIT_MAX, 10),
        notificationLimitMax: parsePositiveInt(env.NOTIFICATION_LIMIT_MAX, 5),
        downloadLimitMax: parsePositiveInt(env.DOWNLOAD_LIMIT_MAX, 5),
        aiLimitMax: parsePositiveInt(env.AI_LIMIT_MAX, 3),
        bitTorrentLimitMax: parsePositiveInt(env.BIT_TORRENT_LIMIT_MAX, 5),
    }
}

/** 计算 Hook 优先级（数值越大越先执行，保持旧版类型顺序） */
export function getHookPriority(type: string): number {
    switch (type) {
        case 'regular':
            return 60
        case 'notification':
            return 50
        case 'webhook':
            return 40
        case 'aiSummary':
            return 30
        case 'download':
            return 20
        case 'bitTorrent':
            return 10
        default:
            return 0
    }
}

function describeError(error: unknown): string {
    if (error instanceof Error) {
        const name = error.name === 'TimeoutError' ? '任务超时' : error.name
        return `${name}: ${sanitizeLogText(error.message, 300)}`
    }
    return sanitizeLogText(error, 300)
}

export class HookQueues {
    readonly hook: PQueue
    readonly notification: PQueue
    readonly download: PQueue
    readonly ai: PQueue
    readonly bitTorrent: PQueue
    readonly config: HookQueueConfig

    constructor(config: HookQueueConfig = resolveHookQueueConfig()) {
        this.config = config
        this.hook = new PQueue({ concurrency: config.hookLimitMax })
        this.notification = new PQueue({ concurrency: config.notificationLimitMax })
        this.download = new PQueue({ concurrency: config.downloadLimitMax })
        this.ai = new PQueue({ concurrency: config.aiLimitMax })
        this.bitTorrent = new PQueue({ concurrency: config.bitTorrentLimitMax })
    }

    private enqueue(queue: PQueue, task: () => Promise<unknown>, options: HookQueueTaskOptions = {}): Promise<void> {
        const timeout = options.timeoutMs ?? DEFAULT_HOOK_TASK_TIMEOUT_MS
        const label = options.label ?? 'hook'
        const promise = queue.add(async () => {
            try {
                await task()
            } catch (error) {
                logger.error(`Hook 队列任务失败（${sanitizeLogText(label, 120)}）: ${describeError(error)}`)
            }
        }, {
            priority: options.priority,
            timeout,
        }).catch((error: unknown) => {
            logger.error(`Hook 队列任务超时或异常（${sanitizeLogText(label, 120)}）: ${describeError(error)}`)
        })
        return promise.then(() => undefined)
    }

    /** 主 Hook 队列（按 Hook 类型优先级排序） */
    addHook(task: () => Promise<unknown>, options: HookQueueTaskOptions = {}): Promise<void> {
        return this.enqueue(this.hook, task, options)
    }

    /** 通知推送子队列 */
    addNotification(task: () => Promise<unknown>, options: HookQueueTaskOptions = {}): Promise<void> {
        return this.enqueue(this.notification, task, options)
    }

    addDownload(task: () => Promise<unknown>, options: HookQueueTaskOptions = {}): Promise<void> {
        return this.enqueue(this.download, task, options)
    }

    addAi(task: () => Promise<unknown>, options: HookQueueTaskOptions = {}): Promise<void> {
        return this.enqueue(this.ai, task, options)
    }

    addBitTorrent(task: () => Promise<unknown>, options: HookQueueTaskOptions = {}): Promise<void> {
        return this.enqueue(this.bitTorrent, task, options)
    }

    /** 等待所有队列空闲（测试与优雅收尾使用） */
    async waitForIdle(): Promise<void> {
        await Promise.all([
            this.hook.onIdle(),
            this.notification.onIdle(),
            this.download.onIdle(),
            this.ai.onIdle(),
            this.bitTorrent.onIdle(),
        ])
    }
}

/** 模块级默认队列（单实例进程内共享） */
export const hookQueues = new HookQueues()
