/**
 * OPML 导入服务（事务化 + 每用户订阅数量上限）
 *
 * - 仅创建未存在的 URL，跳过重复/非法 URL，不立即抓取
 * - 单次导入在数据库事务内执行：达到订阅上限或发生未预期错误时整体回滚
 * - 每用户订阅上限由 MAX_FEEDS_PER_USER 配置（默认 500；0 表示不限制）
 */
import type { DataSource } from 'typeorm'
import { assertFeedQuota, resolveMaxFeedsPerUser, withFeedQuotaLock } from './feed-quota.service'
import { Feed } from '@/server/entities/feed.entity'
import { Category } from '@/server/entities/category.entity'
import { Errors } from '@/server/utils/errors'
import { feedUrlSchema } from '@/server/schemas/rss'
import { OpmlParseError, parseOpml } from '@/lib/rss/opml'
import { RSS_CRON_DEFAULT } from '@/lib/rss/constants'
import { logger } from '@/server/utils/logger'
import { sanitizeLogText } from '@/server/utils/log-sanitize'

export interface OpmlImportResult {
    total: number
    imported: number
    skipped: number
    failed: number
    errors: string[]
    categoryNames: string[]
}

export async function importOpmlForUser(options: {
    dataSource: DataSource
    userId: string
    content: string
    maxFeedsPerUser?: number
}): Promise<OpmlImportResult> {
    const { dataSource, userId, content } = options
    const maxFeedsPerUser = options.maxFeedsPerUser ?? resolveMaxFeedsPerUser()

    let parsed: ReturnType<typeof parseOpml>
    try {
        parsed = parseOpml(content)
    } catch (error: unknown) {
        const message = error instanceof OpmlParseError ? error.message : 'OPML 文件格式无效'
        throw Errors.badRequest(message)
    }

    return withFeedQuotaLock(userId, () => dataSource.transaction(async (manager) => {
        const feedRepo = manager.getRepository(Feed)
        const categoryRepo = manager.getRepository(Category)
        const existingFeeds = await feedRepo.find({ where: { userId } })
        const existingUrls = new Set(existingFeeds.map((feed) => feed.url))
        const categories = await categoryRepo.find({ where: { userId } })
        const categoryByName = new Map(categories.map((category) => [category.name.toLowerCase(), category]))
        const seenInFile = new Set<string>()
        const categoryIds: Record<string, string> = {}

        let imported = 0
        let skipped = 0
        let failed = 0
        let wouldCreate = 0
        const errors: string[] = []

        for (const item of parsed.items) {
            const url = item.xmlUrl.trim()
            if (!feedUrlSchema.safeParse(url).success) {
                failed++
                errors.push('无效 URL')
                continue
            }
            if (existingUrls.has(url) || seenInFile.has(url)) {
                skipped++
                continue
            }
            seenInFile.add(url)
            wouldCreate++
            assertFeedQuota(existingFeeds.length, wouldCreate, maxFeedsPerUser)

            let categoryId: string | null = null
            const categoryName = item.categoryName?.trim().slice(0, 256)
            if (categoryName) {
                const key = categoryName.toLowerCase()
                let category = categoryByName.get(key)
                if (!category) {
                    category = await categoryRepo.save(categoryRepo.create({
                        userId,
                        name: categoryName,
                        description: null,
                    }))
                    categoryByName.set(key, category)
                }
                categoryId = category.id
                categoryIds[category.id] = category.name
            }

            const titleCandidate = item.title?.trim().slice(0, 256)
            try {
                await feedRepo.save(feedRepo.create({
                    userId,
                    url,
                    title: titleCandidate && titleCandidate.length > 0 ? titleCandidate : url.slice(0, 256),
                    cron: RSS_CRON_DEFAULT,
                    // 导入默认停用，需用户显式启用后再触发抓取，避免批量导入放大外联/写入压力
                    isEnabled: false,
                    isFullText: false,
                    categoryId,
                }))
                imported++
            } catch (error: unknown) {
                // 数据库写入失败必须整体回滚，避免 PG 事务进入 aborted 状态或产生部分导入
                logger.warn(`OPML 导入写入订阅源失败（${sanitizeLogText(url, 256)}）: ${sanitizeLogText(error, 300)}`)
                throw error
            }
        }

        return {
            total: parsed.items.length,
            imported,
            skipped,
            failed,
            errors,
            categoryNames: Object.values(categoryIds),
        }
    }))
}
