import { defineEventHandler } from 'h3'
import { getDataSource } from '@/server/database'
import { Feed } from '@/server/entities/feed.entity'
import { Category } from '@/server/entities/category.entity'
import { requireAuth } from '@/server/utils/session'
import { validateRequest } from '@/server/utils/validate'
import { successResponse } from '@/server/utils/api-response'
import { Errors } from '@/server/utils/errors'
import { opmlImportSchema } from '@/server/schemas/rss'
import { OpmlParseError, parseOpml } from '@/lib/rss/opml'
import { RSS_CRON_DEFAULT } from '@/lib/rss/constants'

/**
 * 导入 OPML 订阅源（仅创建未存在的 URL，跳过重复；不立即抓取）
 *
 * POST /api/feeds/import body: { content: string }
 */
export default defineEventHandler(async (event) => {
    const user = await requireAuth(event)
    const body = await validateRequest(event, opmlImportSchema, 'body')

    let parsed
    try {
        parsed = parseOpml(body.content)
    } catch (error: unknown) {
        const message = error instanceof OpmlParseError ? error.message : 'OPML 文件格式无效'
        throw Errors.badRequest(message)
    }

    const dataSource = await getDataSource()
    const feedRepo = dataSource.getRepository(Feed)
    const categoryRepo = dataSource.getRepository(Category)
    const existingFeeds = await feedRepo.find({ where: { userId: user.id } })
    const existingUrls = new Set(existingFeeds.map((feed) => feed.url))
    const categories = await categoryRepo.find({ where: { userId: user.id } })
    const categoryByName = new Map(categories.map((category) => [category.name.toLowerCase(), category]))
    const seenInFile = new Set<string>()
    const categoryIds: Record<string, string> = {}

    let imported = 0
    let skipped = 0
    let failed = 0
    const errors: string[] = []

    for (const item of parsed.items) {
        const url = item.xmlUrl.trim()
        if (!/^https?:\/\//i.test(url)) {
            failed++
            errors.push(`无效 URL：${url.slice(0, 120)}`)
            continue
        }
        if (existingUrls.has(url) || seenInFile.has(url)) {
            skipped++
            continue
        }
        seenInFile.add(url)

        let categoryId: string | null = null
        const categoryName = item.categoryName?.trim().slice(0, 256)
        if (categoryName) {
            const key = categoryName.toLowerCase()
            let category = categoryByName.get(key)
            if (!category) {
                category = await categoryRepo.save(categoryRepo.create({ userId: user.id, name: categoryName, description: null }))
                categoryByName.set(key, category)
            }
            categoryId = category.id
            categoryIds[category.id] = category.name
        }

        try {
            await feedRepo.save(feedRepo.create({
                userId: user.id,
                url,
                title: (item.title?.trim().slice(0, 256)) || url.slice(0, 256),
                cron: RSS_CRON_DEFAULT,
                isEnabled: true,
                isFullText: false,
                categoryId,
            }))
            imported++
        } catch (error: unknown) {
            failed++
            errors.push(error instanceof Error ? error.message : '写入失败')
        }
    }

    return successResponse({
        total: parsed.items.length,
        imported,
        skipped,
        failed,
        errors: errors.slice(0, 10),
        categoryNames: Object.values(categoryIds),
    }, '导入完成')
})
