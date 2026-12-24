/**
 * Hook 配置与过滤条件 Schema（zod v4）
 *
 * - 6 类 Hook 配置字段与旧版 JSON 语义对齐，保留未知字段以便旧配置无损往返
 * - filter/filterout 字段长度上限、正则可编译校验与体积表达式校验
 * - notification 远程推送地址条件必填；AI responseFormat 兼容旧值 json → json_object
 */

import { z } from 'zod'
import { PushAllInOne } from 'push-all-in-one'
import { paginationSchema } from '@/server/utils/api-response'
import { isValidRegex } from '@/lib/hooks/filter'
import { isValidDataSize } from '@/lib/utils/bytes'
import { HOOK_SECRET_MASK } from '@/server/services/hook-secret'
import { isSensitiveKey } from '@/server/services/hook-log-sanitize'
import {
    AI_ACTIONS,
    AI_CONTENT_TYPES,
    AI_RESPONSE_FORMATS,
    BIT_TORRENT_TYPES,
    HOOK_LOG_STATUSES,
    HOOK_LOG_TYPES,
    HOOK_TYPES,
    MAX_FILTER_LIMIT,
    MAX_FILTER_TIME_SECONDS,
    WEBHOOK_METHODS,
} from '@/lib/hooks/constants'
import type { HookType } from '@/lib/hooks/types'

const pushTypeKeys = Object.keys(PushAllInOne) as [string, ...string[]]

const HOOK_CONFIG_MAX_BYTES = 16 * 1024
const FILTER_CONDITION_MAX_BYTES = 16 * 1024

/** push-all-in-one 渠道选项（供后续 options API 与前端使用） */
export const PUSH_TYPE_OPTIONS = Object.entries(PushAllInOne).map(([value, item]) => ({
    value,
    label: item.namespace,
}))

function isSafeHttpUrl(value: string): boolean {
    try {
        const url = new URL(value)
        return (url.protocol === 'http:' || url.protocol === 'https:') && !url.username && !url.password
    } catch {
        return false
    }
}

function httpUrlSchema(max: number) {
    return z.string().trim().min(1, 'URL 不能为空').max(max, 'URL 过长')
        .refine(isSafeHttpUrl, '仅支持不含凭据的 http/https URL')
}

function emptyToUndefined<T extends z.ZodType>(schema: T) {
    return z.preprocess((value) => (value === '' ? undefined : value), schema.optional())
}

function jsonByteLength(value: unknown): number {
    try {
        const text = JSON.stringify(value)
        if (text === undefined) {
            return 0
        }
        return new TextEncoder().encode(text).byteLength
    } catch {
        return Number.POSITIVE_INFINITY
    }
}

function boundedJsonRecordSchema(maxBytes: number) {
    return z.record(z.string(), z.unknown())
        .refine((value) => jsonByteLength(value) <= maxBytes, `JSON 内容不能超过 ${maxBytes} 字节`)
}

function boundedJsonDataSchema(maxBytes: number) {
    return z.union([z.record(z.string(), z.unknown()), z.array(z.unknown())])
        .refine((value) => jsonByteLength(value) <= maxBytes, `JSON 内容不能超过 ${maxBytes} 字节`)
}

function bytesSettingSchema() {
    return z.preprocess(
        (value) => (value === '' ? undefined : value),
        z.union([
            z.number().nonnegative('体积不能为负数'),
            z.string().trim().min(1, '体积格式无效').max(64, '体积字符串过长'),
        ]).optional().refine(
            (value) => value === undefined || isValidDataSize(value),
            '体积格式无效，示例：1 GiB、2 MB、2048',
        ),
    )
}

function regexFieldSchema(max: number) {
    return z.string().max(max, `正则表达式不能超过 ${max} 个字符`)
        .refine(isValidRegex, '正则表达式无效')
        .optional()
}

// ---------- 过滤条件 ----------

export const hookFilterSchema = z.object({
    limit: z.number().int().min(0).max(MAX_FILTER_LIMIT).optional(),
    time: z.number().int().min(0).max(MAX_FILTER_TIME_SECONDS).optional(),
    link: regexFieldSchema(2048),
    title: regexFieldSchema(256),
    content: regexFieldSchema(2048),
    summary: regexFieldSchema(1024),
    author: regexFieldSchema(256),
    categories: regexFieldSchema(256),
    enclosureUrl: regexFieldSchema(2048),
    enclosureType: regexFieldSchema(256),
    enclosureLength: bytesSettingSchema(),
}).loose().refine(
    (value) => jsonByteLength(value) <= FILTER_CONDITION_MAX_BYTES,
    `过滤条件内容不能超过 ${FILTER_CONDITION_MAX_BYTES} 字节`,
)

export const hookFilterOutSchema = z.object({
    link: regexFieldSchema(2048),
    title: regexFieldSchema(256),
    content: regexFieldSchema(2048),
    summary: regexFieldSchema(1024),
    author: regexFieldSchema(256),
    categories: regexFieldSchema(256),
    enclosureUrl: regexFieldSchema(2048),
    enclosureType: regexFieldSchema(256),
}).loose().refine(
    (value) => jsonByteLength(value) <= FILTER_CONDITION_MAX_BYTES,
    `排除条件内容不能超过 ${FILTER_CONDITION_MAX_BYTES} 字节`,
)

// ---------- 6 类 Hook 配置 ----------

export const notificationConfigSchema = z.object({
    type: z.enum(pushTypeKeys),
    config: boundedJsonRecordSchema(8192),
    option: boundedJsonRecordSchema(8192).optional(),
    isMergePush: z.boolean().default(false),
    isMarkdown: z.boolean().default(false),
    isSnippet: z.boolean().default(false),
    onlySummary: z.boolean().default(false),
    useAiSummary: z.boolean().default(false),
    appendAiSummary: z.boolean().default(false),
    maxLength: z.number().int().min(0).max(65535).default(4096),
    isRemotePush: z.boolean().default(false),
    remotePushUrl: emptyToUndefined(httpUrlSchema(1024)),
    remoteForwardKey: z.string().max(1024).optional(),
}).loose().superRefine((value, ctx) => {
    if (value.isRemotePush && !value.remotePushUrl) {
        ctx.addIssue({
            code: 'custom',
            path: ['remotePushUrl'],
            message: '启用远程推送时必须填写远程推送地址',
        })
    }
}).refine(
    (value) => jsonByteLength(value) <= HOOK_CONFIG_MAX_BYTES,
    `Hook 配置内容不能超过 ${HOOK_CONFIG_MAX_BYTES} 字节`,
)

export const webhookConfigSchema = z.object({
    url: httpUrlSchema(1024),
    method: z.enum(WEBHOOK_METHODS).default('GET'),
    query: boundedJsonRecordSchema(1024).optional(),
    data: boundedJsonDataSchema(2048).optional(),
    headers: boundedJsonRecordSchema(2048).optional(),
    timeout: z.number().int().min(1).max(3600).default(60),
}).loose().refine(
    (value) => jsonByteLength(value) <= HOOK_CONFIG_MAX_BYTES,
    `Hook 配置内容不能超过 ${HOOK_CONFIG_MAX_BYTES} 字节`,
)

export const downloadConfigSchema = z.object({
    suffixes: z.string().min(1, '匹配后缀名不能为空').max(256, '匹配后缀名过长')
        .refine(isValidRegex, '匹配后缀正则无效'),
    skipHashes: z.string().max(256, '跳过文件哈希列表过长').default(''),
    timeout: z.number().int().min(1).max(3600).default(60),
}).loose().refine(
    (value) => jsonByteLength(value) <= HOOK_CONFIG_MAX_BYTES,
    `Hook 配置内容不能超过 ${HOOK_CONFIG_MAX_BYTES} 字节`,
)

export const bitTorrentConfigSchema = z.object({
    type: z.enum(BIT_TORRENT_TYPES),
    baseUrl: httpUrlSchema(1024),
    username: z.string().min(1, '用户名不能为空').max(128),
    password: z.string().min(1, '密码不能为空').max(128),
    downloadPath: z.string().max(256).optional(),
    maxSize: bytesSettingSchema(),
    minDiskSize: bytesSettingSchema(),
    autoRemove: z.boolean().default(false),
}).loose().refine(
    (value) => jsonByteLength(value) <= HOOK_CONFIG_MAX_BYTES,
    `Hook 配置内容不能超过 ${HOOK_CONFIG_MAX_BYTES} 字节`,
)

const aiResponseFormatInputSchema = z.preprocess(
    (value) => (value === 'json' ? 'json_object' : value),
    z.enum(AI_RESPONSE_FORMATS).optional(),
)

export const aiConfigSchema = z.object({
    type: z.literal('openAI'),
    action: z.enum(AI_ACTIONS).default('summary'),
    apiKey: z.string().min(1, 'API Key 不能为空').max(128),
    model: z.string().max(128).optional(),
    endpoint: emptyToUndefined(httpUrlSchema(2048)),
    prompt: z.string().max(2048).optional(),
    timeout: z.number().int().min(1).max(3600).default(120),
    temperature: z.number().min(0).max(1).default(0),
    maxContextLength: z.number().int().min(1).max(1_000_000).default(4096),
    maxTokens: z.number().int().min(1).max(1_000_000).default(2048),
    responseFormat: aiResponseFormatInputSchema,
    minContentLength: z.number().int().min(0).max(10_000_000).default(1024),
    isOnlySummaryEmpty: z.boolean().default(false),
    isSplit: z.boolean().default(true),
    isIncludeTitle: z.boolean().default(true),
    contentType: z.enum(AI_CONTENT_TYPES).default('text'),
}).loose().transform((value) => ({
    ...value,
    model: value.model && value.model.trim().length > 0 ? value.model : 'gpt-3.5-turbo',
    endpoint: value.endpoint ?? 'https://api.openai.com/v1',
    responseFormat: value.responseFormat ?? (value.action === 'summary' ? 'text' : 'json_object'),
})).refine(
    (value) => jsonByteLength(value) <= HOOK_CONFIG_MAX_BYTES,
    `Hook 配置内容不能超过 ${HOOK_CONFIG_MAX_BYTES} 字节`,
)

export const regularConfigSchema = z.object({
    contentRegular: z.string().min(1, '正文正则不能为空').max(2048, '正文正则过长')
        .refine(isValidRegex, '正文正则无效'),
    contentReplace: z.string().max(2048, '替换内容过长').default(''),
}).loose().refine(
    (value) => jsonByteLength(value) <= HOOK_CONFIG_MAX_BYTES,
    `Hook 配置内容不能超过 ${HOOK_CONFIG_MAX_BYTES} 字节`,
)

export const hookConfigSchemas = {
    notification: notificationConfigSchema,
    webhook: webhookConfigSchema,
    download: downloadConfigSchema,
    bitTorrent: bitTorrentConfigSchema,
    aiSummary: aiConfigSchema,
    regular: regularConfigSchema,
} as const

// ---------- Hook CRUD Schema ----------

export const hookTypeSchema = z.enum(HOOK_TYPES)

const feedIdsSchema = z.array(z.string().min(1).max(255)).max(500)
const proxyConfigIdSchema = z.string().min(1).max(255).nullable().optional()

export const createHookSchema = z.discriminatedUnion('type', [
    z.object({
        name: z.string().trim().min(1, 'Hook 名称不能为空').max(256),
        type: z.literal('notification'),
        config: notificationConfigSchema,
        filter: hookFilterSchema.default({}),
        filterout: hookFilterOutSchema.default({}),
        isReversed: z.boolean().default(false),
        proxyConfigId: proxyConfigIdSchema,
        feedIds: feedIdsSchema.optional(),
    }),
    z.object({
        name: z.string().trim().min(1, 'Hook 名称不能为空').max(256),
        type: z.literal('webhook'),
        config: webhookConfigSchema,
        filter: hookFilterSchema.default({}),
        filterout: hookFilterOutSchema.default({}),
        isReversed: z.boolean().default(false),
        proxyConfigId: proxyConfigIdSchema,
        feedIds: feedIdsSchema.optional(),
    }),
    z.object({
        name: z.string().trim().min(1, 'Hook 名称不能为空').max(256),
        type: z.literal('download'),
        config: downloadConfigSchema,
        filter: hookFilterSchema.default({}),
        filterout: hookFilterOutSchema.default({}),
        isReversed: z.boolean().default(false),
        proxyConfigId: proxyConfigIdSchema,
        feedIds: feedIdsSchema.optional(),
    }),
    z.object({
        name: z.string().trim().min(1, 'Hook 名称不能为空').max(256),
        type: z.literal('bitTorrent'),
        config: bitTorrentConfigSchema,
        filter: hookFilterSchema.default({}),
        filterout: hookFilterOutSchema.default({}),
        isReversed: z.boolean().default(false),
        proxyConfigId: proxyConfigIdSchema,
        feedIds: feedIdsSchema.optional(),
    }),
    z.object({
        name: z.string().trim().min(1, 'Hook 名称不能为空').max(256),
        type: z.literal('aiSummary'),
        config: aiConfigSchema,
        filter: hookFilterSchema.default({}),
        filterout: hookFilterOutSchema.default({}),
        isReversed: z.boolean().default(false),
        proxyConfigId: proxyConfigIdSchema,
        feedIds: feedIdsSchema.optional(),
    }),
    z.object({
        name: z.string().trim().min(1, 'Hook 名称不能为空').max(256),
        type: z.literal('regular'),
        config: regularConfigSchema,
        filter: hookFilterSchema.default({}),
        filterout: hookFilterOutSchema.default({}),
        isReversed: z.boolean().default(false),
        proxyConfigId: proxyConfigIdSchema,
        feedIds: feedIdsSchema.optional(),
    }),
])

/** 更新校验阶段将留空/掩码的敏感字段替换为占位值，由服务层合并已存密钥后再做最终校验 */
function fillHiddenSecrets(value: unknown): unknown {
    if (Array.isArray(value)) {
        return value.map((item) => fillHiddenSecrets(item))
    }
    if (value && typeof value === 'object') {
        const result: Record<string, unknown> = {}
        for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
            if (isSensitiveKey(key) && (item === '' || item === HOOK_SECRET_MASK)) {
                result[key] = 'placeholder-secret'
            } else {
                result[key] = fillHiddenSecrets(item)
            }
        }
        return result
    }
    return value
}

export const updateHookSchema = z.object({
    name: z.string().trim().min(1, 'Hook 名称不能为空').max(256).optional(),
    type: hookTypeSchema.optional(),
    config: z.record(z.string(), z.unknown()).optional(),
    filter: hookFilterSchema.optional(),
    filterout: hookFilterOutSchema.optional(),
    isReversed: z.boolean().optional(),
    proxyConfigId: proxyConfigIdSchema,
    feedIds: feedIdsSchema.optional(),
}).superRefine((value, ctx) => {
    if (!value.type) {
        return
    }
    if (!value.config) {
        ctx.addIssue({
            code: 'custom',
            path: ['config'],
            message: '修改 Hook 类型时必须同时提供 config',
        })
        return
    }
    const parsed = parseHookConfig(value.type, fillHiddenSecrets(value.config))
    if (!parsed.success) {
        for (const issue of parsed.error.issues) {
            ctx.addIssue({
                code: 'custom',
                path: ['config', ...issue.path],
                message: issue.message,
            })
        }
    }
}).refine(
    (value) => Object.keys(value).length > 0,
    '至少提供一个待更新字段',
)

export const hookQuerySchema = paginationSchema.extend({
    type: hookTypeSchema.optional(),
    keyword: z.string().trim().max(256).optional(),
    isReversed: z.enum(['true', 'false']).optional()
        .transform((value) => (value === undefined ? undefined : value === 'true')),
})

export const hookLogQuerySchema = paginationSchema.extend({
    type: z.enum(HOOK_LOG_TYPES).optional(),
    status: z.enum(HOOK_LOG_STATUSES).optional(),
    hookId: z.string().min(1).max(255).optional(),
    feedId: z.string().min(1).max(255).optional(),
})

/** 校验指定类型 Hook 的 config，并返回带默认值的解析结果 */
export function parseHookConfig(type: HookType, config: unknown): { success: true, data: unknown } | { success: false, error: z.ZodError } {
    const result = hookConfigSchemas[type].safeParse(config)
    if (result.success) {
        return { success: true, data: result.data }
    }
    return { success: false, error: result.error }
}
