import { describe, expect, it } from 'vitest'
import type { DataSource } from 'typeorm'
import { FullTextQueue, resolveFullTextQueueConfig, type FullTextJob, type FullTextQueueConfig } from './fulltext-queue.service'
import { FetchHttpError } from '@/lib/rss/fetcher'

const dummyDataSource = {
    getRepository: () => ({
        update: () => Promise.resolve(),
    }),
} as unknown as DataSource

function job(link: string, articleId = link): FullTextJob {
    return { dataSource: dummyDataSource, articleId, link, title: articleId }
}

function fastConfig(overrides: Partial<FullTextQueueConfig> = {}): FullTextQueueConfig {
    return {
        concurrency: 5,
        domainConcurrency: 1,
        domainIntervalMs: 0,
        maxAttempts: 3,
        retryBaseMs: 5,
        maxRetryDelayMs: 200,
        maxPending: 100,
        ...overrides,
    }
}

function delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms))
}

describe('resolveFullTextQueueConfig', () => {
    it('读取默认值与环境变量，非法值回退默认', () => {
        expect(resolveFullTextQueueConfig({})).toEqual({
            concurrency: 5,
            domainConcurrency: 1,
            domainIntervalMs: 1000,
            maxAttempts: 3,
            retryBaseMs: 2000,
            maxRetryDelayMs: 600000,
            maxPending: 1000,
        })
        expect(resolveFullTextQueueConfig({
            FULLTEXT_CONCURRENCY: '3',
            FULLTEXT_DOMAIN_CONCURRENCY: '2',
            FULLTEXT_DOMAIN_INTERVAL_MS: '0',
            FULLTEXT_MAX_ATTEMPTS: '4',
            FULLTEXT_RETRY_BASE_MS: '50',
            FULLTEXT_MAX_RETRY_DELAY_MS: '5000',
            FULLTEXT_MAX_PENDING: '50',
        })).toEqual({
            concurrency: 3,
            domainConcurrency: 2,
            domainIntervalMs: 0,
            maxAttempts: 4,
            retryBaseMs: 50,
            maxRetryDelayMs: 5000,
            maxPending: 50,
        })
        expect(resolveFullTextQueueConfig({
            FULLTEXT_CONCURRENCY: '0',
            FULLTEXT_DOMAIN_CONCURRENCY: 'abc',
            FULLTEXT_DOMAIN_INTERVAL_MS: '-1',
        })).toMatchObject({ concurrency: 5, domainConcurrency: 1, domainIntervalMs: 1000 })
    })
})

describe('FullTextQueue', () => {
    it('同一链接（忽略 hash）排队/重试期间只入队一次，并合并多个文章目标', async () => {
        const calls: string[] = []
        const targetCounts: number[] = []
        const queue = new FullTextQueue({
            config: fastConfig(),
            processor: async (item, targets) => {
                calls.push(item.link)
                targetCounts.push(targets.length)
                await delay(10)
            },
        })
        expect(queue.enqueue(job('https://example.com/post#a', 'article-1'))).toBe('queued')
        expect(queue.enqueue(job('https://example.com/post#b', 'article-2'))).toBe('merged')
        expect(queue.enqueue(job('https://example.com/post#c', 'article-1'))).toBe('merged')
        await queue.waitForIdle()
        expect(calls).toHaveLength(1)
        expect(targetCounts).toEqual([2])
        // 完成后再次入队允许（后续重试/刷新）
        expect(queue.enqueue(job('https://example.com/post'))).toBe('queued')
        await queue.waitForIdle()
        expect(calls).toHaveLength(2)
    })

    it('达到队列容量上限后拒绝新链接入队', async () => {
        const calls: string[] = []
        const queue = new FullTextQueue({
            config: fastConfig({ maxPending: 1 }),
            processor: async () => {
                calls.push('hit')
                await delay(20)
            },
        })
        expect(queue.enqueue(job('https://example.com/1'))).toBe('queued')
        expect(queue.enqueue(job('https://example.com/2'))).toBe('rejected')
        await queue.waitForIdle()
        expect(calls).toEqual(['hit'])
    })

    it('同步抛错不会泄漏队列状态，waitForIdle 正常返回', async () => {
        const queue = new FullTextQueue({
            config: fastConfig({ maxAttempts: 1 }),
            processor: () => {
                throw new Error('sync boom')
            },
        })
        expect(queue.enqueue(job('https://sync.example.com/post'))).toBe('queued')
        await queue.waitForIdle()
        expect(queue.enqueue(job('https://sync.example.com/post'))).toBe('queued')
        await queue.waitForIdle()
    })

    it('最终失败后释放链接去重，可重新入队', async () => {
        let attempts = 0
        const queue = new FullTextQueue({
            config: fastConfig({ maxAttempts: 1 }),
            processor: async () => {
                await Promise.resolve()
                attempts += 1
                throw new FetchHttpError(404, 'Not Found')
            },
        })
        expect(queue.enqueue(job('https://retry.example.com/post'))).toBe('queued')
        await queue.waitForIdle()
        expect(queue.enqueue(job('https://retry.example.com/post'))).toBe('queued')
        await queue.waitForIdle()
        expect(attempts).toBe(2)
    })

    it('同一域名并发不超过上限且遵守最小请求间隔', async () => {
        let activeForDomain = 0
        let maxActive = 0
        const starts: number[] = []
        const queue = new FullTextQueue({
            config: fastConfig({ domainConcurrency: 1, domainIntervalMs: 40 }),
            processor: async () => {
                activeForDomain += 1
                maxActive = Math.max(maxActive, activeForDomain)
                starts.push(Date.now())
                await delay(10)
                activeForDomain -= 1
            },
        })
        queue.enqueue(job('https://a.example.com/1'))
        queue.enqueue(job('https://a.example.com/2'))
        queue.enqueue(job('https://a.example.com/3'))
        await queue.waitForIdle()
        expect(maxActive).toBe(1)
        expect(starts).toHaveLength(3)
        for (let index = 1; index < starts.length; index += 1) {
            expect(starts[index]! - starts[index - 1]!).toBeGreaterThanOrEqual(30)
        }
    })

    it('全局并发不超过上限，且不同域名可并行', async () => {
        let active = 0
        let maxActive = 0
        const queue = new FullTextQueue({
            config: fastConfig({ concurrency: 2, domainConcurrency: 1, domainIntervalMs: 0 }),
            processor: async () => {
                active += 1
                maxActive = Math.max(maxActive, active)
                await delay(30)
                active -= 1
            },
        })
        queue.enqueue(job('https://a.example.com/1'))
        queue.enqueue(job('https://b.example.com/1'))
        queue.enqueue(job('https://c.example.com/1'))
        await queue.waitForIdle()
        expect(maxActive).toBe(2)
    })

    it('429 按 Retry-After 退避后重试成功', async () => {
        const starts: number[] = []
        let attempts = 0
        const queue = new FullTextQueue({
            config: fastConfig({ maxAttempts: 2, retryBaseMs: 5, maxRetryDelayMs: 200 }),
            processor: async () => {
                await Promise.resolve()
                attempts += 1
                starts.push(Date.now())
                if (attempts === 1) {
                    throw new FetchHttpError(429, 'Too Many Requests', 60)
                }
            },
        })
        queue.enqueue(job('https://rate.example.com/post'))
        await queue.waitForIdle()
        expect(attempts).toBe(2)
        expect(starts[1]! - starts[0]!).toBeGreaterThanOrEqual(50)
    })

    it('超过最大尝试次数后放弃；非重试 4xx 不重试', async () => {
        let serverErrorAttempts = 0
        const queue = new FullTextQueue({
            config: fastConfig({ maxAttempts: 3, retryBaseMs: 1, maxRetryDelayMs: 5 }),
            processor: async () => {
                await Promise.resolve()
                serverErrorAttempts += 1
                throw new FetchHttpError(503, 'Service Unavailable')
            },
        })
        queue.enqueue(job('https://error.example.com/post'))
        await queue.waitForIdle()
        expect(serverErrorAttempts).toBe(3)

        let notFoundAttempts = 0
        const notFoundQueue = new FullTextQueue({
            config: fastConfig({ maxAttempts: 3, retryBaseMs: 1, maxRetryDelayMs: 5 }),
            processor: async () => {
                await Promise.resolve()
                notFoundAttempts += 1
                throw new FetchHttpError(404, 'Not Found')
            },
        })
        notFoundQueue.enqueue(job('https://missing.example.com/post'))
        await notFoundQueue.waitForIdle()
        expect(notFoundAttempts).toBe(1)
    })

    it('processor 抛写回错误时按失败重试，第二次成功', async () => {
        let calls = 0
        const queue = new FullTextQueue({
            config: fastConfig({ maxAttempts: 2, retryBaseMs: 5, maxRetryDelayMs: 50 }),
            processor: async () => {
                await Promise.resolve()
                calls += 1
                if (calls === 1) {
                    throw new Error('db write failed')
                }
            },
        })
        expect(queue.enqueue(job('https://db.example.com/post'))).toBe('queued')
        await queue.waitForIdle()
        expect(calls).toBe(2)
    })

    it('waitForArticles：未入队立即完成，入队后完成/超时返回对应结果', async () => {
        let release: (() => void) | undefined
        const queue = new FullTextQueue({
            config: fastConfig(),
            processor: async () => {
                await new Promise<void>((resolve) => {
                    release = resolve
                })
            },
        })
        await expect(queue.waitForArticles(['not-queued'], 50)).resolves.toBe('completed')
        queue.enqueue(job('https://wait.example.com/post', 'wait-article'))
        const waiting = queue.waitForArticles(['wait-article'], 500)
        await delay(10)
        release?.()
        await expect(waiting).resolves.toBe('completed')
        await queue.waitForIdle()

        const slowQueue = new FullTextQueue({
            config: fastConfig(),
            processor: async () => {
                await delay(150)
            },
        })
        slowQueue.enqueue(job('https://slow-wait.example.com/post', 'slow-article'))
        await expect(slowQueue.waitForArticles(['slow-article'], 30)).resolves.toBe('timed-out')
        await slowQueue.waitForIdle()
    })

    it('无效链接不入队', async () => {
        let called = false
        const queue = new FullTextQueue({
            config: fastConfig(),
            processor: async () => {
                await Promise.resolve()
                called = true
            },
        })
        expect(queue.enqueue(job('not-a-url'))).toBe('rejected')
        expect(queue.enqueue(job('ftp://example.com/post'))).toBe('rejected')
        await queue.waitForIdle()
        expect(called).toBe(false)
    })
})
