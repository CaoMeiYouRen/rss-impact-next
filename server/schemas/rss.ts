/**
 * RSS 模块 API 请求 Schema（zod v4）
 *
 * - Feed / Category / Article / ProxyConfig 的创建、更新、查询参数校验
 * - ProxyConfig URL 协议白名单（http/https/socks/socks5，对齐旧版校验器）
 */

import { z } from 'zod'
import { RssCron, type RssCronType } from '@/lib/rss/constants'
import { paginationSchema } from '@/server/utils/api-response'

const cronKeys = Object.keys(RssCron) as [RssCronType, ...RssCronType[]]

/** 订阅源 URL（Feed.url） */
export const feedUrlSchema = z.string().max(2048, 'URL 过长').refine((value) => {
    try {
        const url = new URL(value)
        return url.protocol === 'http:' || url.protocol === 'https:'
    } catch {
        return false
    }
}, '仅支持 http/https URL')

/** 代理 URL（支持 http/https/socks/socks5 协议） */
const proxyUrlSchema = z.string().max(2048).refine(
    (value) => /^(https?|socks5?):\/\//i.test(value),
    '仅支持 http/https/socks/socks5 协议',
)

/** 通用 id 参数 */
export const idParamSchema = z.object({
    id: z.string().min(1).max(255),
})

// ---------- Feed ----------

export const createFeedSchema = z.object({
    url: feedUrlSchema,
    title: z.string().trim().max(256).optional(),
    cron: z.enum(cronKeys).optional(),
    isEnabled: z.boolean().optional(),
    categoryId: z.string().min(1).max(255).nullable().optional(),
    isFullText: z.boolean().optional(),
    proxyConfigId: z.string().min(1).max(255).nullable().optional(),
    maxRetries: z.number().int().min(0).max(10).optional(),
})

/** 更新 Schema 公共约束：至少提供一个字段，拒绝空对象（no-op 写入） */
function requireAtLeastOneField<T extends z.ZodObject<z.ZodRawShape>>(schema: T): T {
    return schema.refine((value) => Object.keys(value).length > 0, '至少提供一个待更新字段')
}

export const updateFeedSchema = requireAtLeastOneField(createFeedSchema.partial())

export const feedQuerySchema = paginationSchema.extend({
    categoryId: z.string().min(1).max(255).optional(),
})

export const feedPreviewSchema = z.object({
    url: feedUrlSchema,
    proxyConfigId: z.string().min(1).max(255).nullable().optional(),
})

export const opmlImportSchema = z.object({
    content: z.string().min(1, 'OPML 内容不能为空').max(10 * 1024 * 1024, 'OPML 文件不能超过 10MB'),
})

// ---------- Category ----------

export const createCategorySchema = z.object({
    name: z.string().trim().min(1, '分类名称不能为空').max(256),
    description: z.string().trim().max(1024).nullable().optional(),
})

export const updateCategorySchema = requireAtLeastOneField(createCategorySchema.partial())

// ---------- Article ----------

export const articleQuerySchema = paginationSchema.extend({
    feedId: z.string().min(1).max(255).optional(),
    isRead: z.enum(['true', 'false']).optional()
        .transform((value) => (value === undefined ? undefined : value === 'true')),
    keyword: z.string().trim().max(256).optional(),
})

export const updateArticleReadSchema = z.object({
    isRead: z.boolean().optional(),
})

export const batchUpdateArticleReadSchema = z.object({
    ids: z.array(z.string().min(1).max(255)).min(1, '至少选择一篇文章').max(100),
    isRead: z.boolean().optional(),
})

// ---------- ProxyConfig ----------

export const createProxyConfigSchema = z.object({
    name: z.string().trim().min(1, '代理名称不能为空').max(256),
    url: proxyUrlSchema,
})

export const updateProxyConfigSchema = requireAtLeastOneField(createProxyConfigSchema.partial())
