import { defineEventHandler } from 'h3'
import { getDataSource } from '@/server/database'
import { Article } from '@/server/entities/article.entity'
import { requireAuth } from '@/server/utils/session'
import { validateRequest } from '@/server/utils/validate'
import { successResponse } from '@/server/utils/api-response'
import { Errors } from '@/server/utils/errors'
import { idParamSchema } from '@/server/schemas/rss'
import { sanitizeHtml } from '@/lib/rss/sanitize'

/**
 * 文章详情（用户隔离；含正文）
 *
 * GET /api/articles/:id
 *
 * 安全边界（审计 RG-W01 处置）：content 为入库原文，出口统一经过 DOMPurify 清洗，
 * 前端可直接 v-html 渲染，防止存储型 XSS。
 */
export default defineEventHandler(async (event) => {
    const user = await requireAuth(event)
    const params = await validateRequest(event, idParamSchema, 'params')

    const dataSource = await getDataSource()
    const repository = dataSource.getRepository(Article)
    const article = await repository.findOneBy({ id: params.id, userId: user.id })
    if (!article) {
        throw Errors.notFound('文章')
    }

    // 出口清洗：正文 HTML 经 DOMPurify 过滤（存储保持原文，渲染侧安全）
    if (article.content) {
        article.content = sanitizeHtml(article.content)
    }
    return successResponse(article, '查询成功')
})
