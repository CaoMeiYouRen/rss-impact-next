import { defineEventHandler } from 'h3'
import { getDataSource } from '@/server/database'
import { requireAuth } from '@/server/utils/session'
import { validateRequest } from '@/server/utils/validate'
import { successResponse } from '@/server/utils/api-response'
import { opmlImportSchema } from '@/server/schemas/rss'
import { importOpmlForUser } from '@/server/services/opml-import.service'

/**
 * 导入 OPML 订阅源（仅创建未存在的 URL，跳过重复；不立即抓取）
 *
 * POST /api/feeds/import body: { content: string }
 */
export default defineEventHandler(async (event) => {
    const user = await requireAuth(event)
    const body = await validateRequest(event, opmlImportSchema, 'body')
    const dataSource = await getDataSource()
    const result = await importOpmlForUser({
        dataSource,
        userId: user.id,
        content: body.content,
    })

    return successResponse({
        total: result.total,
        imported: result.imported,
        skipped: result.skipped,
        failed: result.failed,
        errors: result.errors.slice(0, 10),
        categoryNames: result.categoryNames,
    }, '导入完成')
})
