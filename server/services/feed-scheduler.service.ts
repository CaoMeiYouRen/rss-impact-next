/**
 * RSS 抓取调度服务
 *
 * - 按订阅源 cron 频率判断是否到期（lastFetchedAt + interval）
 * - p-queue 控制并发抓取
 * - 输出抓取统计（成功/失败/新增文章数）
 */

import PQueue from 'p-queue'
import type { DataSource } from 'typeorm'
import { FeedFetchService } from './feed-fetch.service'
import { getDataSource } from '@/server/database'
import { Feed } from '@/server/entities/feed.entity'
import { getCronIntervalMs } from '@/lib/rss/constants'
import { logger } from '@/server/utils/logger'

export interface FetchAllStats {
    /** 启用的订阅源总数 */
    total: number
    /** 本次到期的订阅源数 */
    dueCount: number
    /** 抓取成功数 */
    successCount: number
    /** 抓取失败数 */
    failedCount: number
    /** 新增文章总数 */
    newArticleCount: number
    /** 跳过（去重命中）文章总数 */
    skippedCount: number
    /** 失败明细 */
    errors: { feedId: string, feedTitle: string, message: string }[]
}

/** 抓取并发上限（对齐旧版 p-queue 语义，防止对目标站点造成压力） */
const DEFAULT_CONCURRENCY = 5

export class FeedSchedulerService {
    private readonly fetchService: FeedFetchService
    private readonly dataSource?: DataSource
    private readonly queue = new PQueue({ concurrency: DEFAULT_CONCURRENCY })

    /**
     * @param options.dataSource 可注入的数据源（测试使用内存库）；未提供时使用应用默认数据源
     */
    constructor(options: { dataSource?: DataSource } = {}) {
        this.dataSource = options.dataSource
        this.fetchService = new FeedFetchService(options.dataSource)
    }

    /**
     * 订阅源是否到期（按 cron 频率）
     *
     * - 未启用 → 不到期
     * - 从未抓取过 → 到期
     * - 距上次抓取时间 >= cron 间隔 → 到期
     */
    isDue(feed: Pick<Feed, 'isEnabled' | 'lastFetchedAt' | 'cron'>, now: Date = new Date()): boolean {
        if (!feed.isEnabled) {
            return false
        }
        if (!feed.lastFetchedAt) {
            return true
        }
        const intervalMs = getCronIntervalMs(feed.cron)
        return now.getTime() - feed.lastFetchedAt.getTime() >= intervalMs
    }

    /**
     * 抓取所有到期订阅源（p-queue 并发控制）
     */
    async fetchAllDue(): Promise<FetchAllStats> {
        const dataSource = this.dataSource ?? await getDataSource()
        const feedRepository = dataSource.getRepository(Feed)
        const feeds = await feedRepository.find({
            where: { isEnabled: true },
            select: { id: true, title: true, cron: true, isEnabled: true, lastFetchedAt: true },
        })

        const stats: FetchAllStats = {
            total: feeds.length,
            dueCount: 0,
            successCount: 0,
            failedCount: 0,
            newArticleCount: 0,
            skippedCount: 0,
            errors: [],
        }

        const dueFeeds = feeds.filter((feed) => this.isDue(feed))
        stats.dueCount = dueFeeds.length
        if (dueFeeds.length === 0) {
            return stats
        }

        logger.withTag('rss-fetch').info(`开始抓取 ${dueFeeds.length}/${feeds.length} 个到期订阅源`)

        await this.queue.addAll(dueFeeds.map((feed) => async () => {
            const result = await this.fetchService.fetchFeed(feed)
            if (result.ok) {
                stats.successCount++
                stats.newArticleCount += result.newArticleCount
                stats.skippedCount += result.skippedCount
            } else {
                stats.failedCount++
                stats.errors.push({
                    feedId: result.feedId,
                    feedTitle: result.feedTitle,
                    message: result.error ?? '未知错误',
                })
            }
        }))

        logger.withTag('rss-fetch').success(
            `抓取完成：成功 ${stats.successCount}，失败 ${stats.failedCount}，新增文章 ${stats.newArticleCount}，跳过 ${stats.skippedCount}`,
        )
        return stats
    }
}
