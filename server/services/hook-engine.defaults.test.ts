import { describe, expect, it } from 'vitest'
import { DEFAULT_AI_SUMMARY_WAIT_OPTIONS } from './hook-engine.service'
import { DEFAULT_HOOK_TASK_TIMEOUT_MS } from './hook-queue'

describe('Hook 默认重试预算', () => {
    it('等待 AI 总结的默认退避总时长低于队列任务超时', () => {
        const { initialInterval, maxInterval } = DEFAULT_AI_SUMMARY_WAIT_OPTIONS
        let delay = initialInterval * 2
        let total = 0
        let retries = 0
        while (delay < maxInterval && retries < DEFAULT_AI_SUMMARY_WAIT_OPTIONS.maxRetries) {
            total += delay
            retries++
            delay *= 2
        }
        expect(maxInterval).toBeLessThan(DEFAULT_HOOK_TASK_TIMEOUT_MS)
        expect(total).toBeLessThan(DEFAULT_HOOK_TASK_TIMEOUT_MS)
        expect(total).toBeLessThanOrEqual(150_000)
    })
})
