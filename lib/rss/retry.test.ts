import { describe, it, expect, vi } from 'vitest'
import { retryBackoff } from './retry'

describe('retryBackoff', () => {
    it('成功时仅执行一次且不重试', async () => {
        const cb = vi.fn(() => 'ok')
        expect(await retryBackoff(cb)).toBe('ok')
        expect(cb).toHaveBeenCalledTimes(1)
    })

    it('maxRetries=0：失败立即抛出（0 次重试）', async () => {
        const cb = vi.fn(() => {
            throw new Error('boom')
        })
        await expect(retryBackoff(cb, { maxRetries: 0, initialInterval: 10 })).rejects.toThrow('boom')
        expect(cb).toHaveBeenCalledTimes(1)
    })

    it('maxRetries=1：失败后重试 1 次，共执行 2 次', async () => {
        let calls = 0
        const cb = vi.fn(() => {
            calls++
            if (calls < 2) {
                throw new Error('boom')
            }
            return 'ok'
        })
        expect(await retryBackoff(cb, { maxRetries: 1, initialInterval: 10 })).toBe('ok')
        expect(cb).toHaveBeenCalledTimes(2)
    })

    it('maxRetries=3：重试耗尽后抛出包装错误（含原始原因）', async () => {
        const cb = vi.fn(() => {
            throw new Error('原始错误')
        })
        const error = await retryBackoff(cb, { maxRetries: 3, initialInterval: 10 }).catch((e: unknown) => e)
        expect(error).toBeInstanceOf(Error)
        expect((error as Error).message).toContain('最大重试次数 3 次')
        expect((error as Error).message).toContain('原始错误')
        expect((error as Error).cause).toBeInstanceOf(Error)
        // 1 次首次执行 + 3 次重试
        expect(cb).toHaveBeenCalledTimes(4)
    })

    it('maxInterval 达到上限后停止重试（不等价于 maxRetries 耗尽）', async () => {
        const cb = vi.fn(() => {
            throw new Error('boom')
        })
        const error = await retryBackoff(cb, { maxRetries: 5, initialInterval: 10, maxInterval: 40 }).catch((e: unknown) => e)
        expect((error as Error).message).toContain('重试间隔已达到上限')
        // 延迟序列：10×2=20 → 10×4=40（达到 40 上限停止），即 1 次首次执行 + 1 次重试
        expect(cb).toHaveBeenCalledTimes(2)
    })

    it('shouldRetry 返回 false 时直接抛出原始错误（不重试、不包装）', async () => {
        const cb = vi.fn(() => {
            throw new Error('不可重试错误')
        })
        await expect(retryBackoff(cb, { maxRetries: 3, initialInterval: 10, shouldRetry: () => false }))
            .rejects.toThrow('不可重试错误')
        expect(cb).toHaveBeenCalledTimes(1)
    })

    it('shouldRetry 按错误条件选择性重试', async () => {
        let calls = 0
        const cb = vi.fn(() => {
            calls++
            throw new Error(calls === 1 ? 'retryable' : 'fatal')
        })
        await expect(retryBackoff(cb, {
            maxRetries: 3,
            initialInterval: 10,
            shouldRetry: (error) => error instanceof Error && error.message === 'retryable',
        })).rejects.toThrow('fatal')
        expect(cb).toHaveBeenCalledTimes(2)
    })
})
