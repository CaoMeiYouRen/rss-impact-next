import { defineEventHandler, setHeader } from 'h3'
import { getDataSource } from '@/server/database'
import { Feed } from '@/server/entities/feed.entity'
import { Category } from '@/server/entities/category.entity'
import { requireAuth } from '@/server/utils/session'
import { serializeOpml, type OpmlExportGroup } from '@/lib/rss/opml'

/**
 * 导出当前用户订阅为 OPML 2.0 文件（按分类分组）
 *
 * GET /api/feeds/export
 */
export default defineEventHandler(async (event) => {
    const user = await requireAuth(event)
    const dataSource = await getDataSource()
    const [feeds, categories] = await Promise.all([
        dataSource.getRepository(Feed).find({ where: { userId: user.id }, order: { createdAt: 'ASC' } }),
        dataSource.getRepository(Category).find({ where: { userId: user.id }, order: { createdAt: 'ASC' } }),
    ])

    const grouped = new Map<string, OpmlExportGroup>()
    for (const category of categories) {
        grouped.set(category.id, { name: category.name, feeds: [] })
    }
    const uncategorized: OpmlExportGroup = { name: null, feeds: [] }
    for (const feed of feeds) {
        const item = { title: feed.title || feed.url, url: feed.url }
        const group = feed.categoryId ? grouped.get(feed.categoryId) : undefined
        if (group) {
            group.feeds.push(item)
        } else {
            uncategorized.feeds.push(item)
        }
    }
    const groups: OpmlExportGroup[] = [...grouped.values(), uncategorized]
    const xml = serializeOpml(groups)

    setHeader(event, 'Content-Type', 'application/xml; charset=utf-8')
    setHeader(event, 'Content-Disposition', 'attachment; filename="rss-impact-subscriptions.opml"')
    return xml
})
