/**
 * 自定义查询 Schema（zod v4）
 */

import { z } from 'zod'
import { hookFilterOutSchema, hookFilterSchema } from './hooks'
import { paginationSchema } from '@/server/utils/api-response'
import { CUSTOM_QUERY_FORMATS, CUSTOM_QUERY_SCOPES } from '@/lib/custom-query/constants'

const idSchema = z.string().min(1).max(255)
const categoryIdsSchema = z.array(idSchema).max(500)
const feedIdsSchema = z.array(idSchema).max(500)

export const customQueryScopeSchema = z.enum(CUSTOM_QUERY_SCOPES)
export const customQueryFormatSchema = z.enum(CUSTOM_QUERY_FORMATS)

export const createCustomQuerySchema = z.object({
    name: z.string().trim().min(1, '查询名称不能为空').max(256),
    scope: customQueryScopeSchema.default('all'),
    format: customQueryFormatSchema.default('rss2.0'),
    useAiSummary: z.boolean().default(false),
    appendAiSummary: z.boolean().default(false),
    filter: hookFilterSchema.default({}),
    filterout: hookFilterOutSchema.default({}),
    categoryIds: categoryIdsSchema.default([]),
    feedIds: feedIdsSchema.default([]),
}).superRefine((value, ctx) => {
    if (value.scope === 'category' && value.categoryIds.length === 0) {
        ctx.addIssue({
            code: 'custom',
            path: ['categoryIds'],
            message: '查询范围为指定分类时必须选择至少一个分类',
        })
    }
    if (value.scope === 'feed' && value.feedIds.length === 0) {
        ctx.addIssue({
            code: 'custom',
            path: ['feedIds'],
            message: '查询范围为指定订阅时必须选择至少一个订阅',
        })
    }
})

export const updateCustomQuerySchema = z.object({
    name: z.string().trim().min(1, '查询名称不能为空').max(256).optional(),
    scope: customQueryScopeSchema.optional(),
    format: customQueryFormatSchema.optional(),
    useAiSummary: z.boolean().optional(),
    appendAiSummary: z.boolean().optional(),
    filter: hookFilterSchema.optional(),
    filterout: hookFilterOutSchema.optional(),
    categoryIds: categoryIdsSchema.optional(),
    feedIds: feedIdsSchema.optional(),
}).superRefine((value, ctx) => {
    if (value.scope === 'category' && value.categoryIds?.length === 0) {
        ctx.addIssue({
            code: 'custom',
            path: ['categoryIds'],
            message: '查询范围为指定分类时必须选择至少一个分类',
        })
    }
    if (value.scope === 'feed' && value.feedIds?.length === 0) {
        ctx.addIssue({
            code: 'custom',
            path: ['feedIds'],
            message: '查询范围为指定订阅时必须选择至少一个订阅',
        })
    }
}).refine(
    (value) => Object.keys(value).length > 0,
    '至少提供一个待更新字段',
)

export const customQueryQuerySchema = paginationSchema.extend({
    keyword: z.string().trim().max(256).optional(),
    format: customQueryFormatSchema.optional(),
})
