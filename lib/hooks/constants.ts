/**
 * Hook 过滤与配置校验共享常量（对齐旧版字段与上限）
 */

import type {
    AIAction,
    AIContentType,
    AIResponseFormat,
    BitTorrentType,
    HookLogStatus,
    HookLogType,
    HookType,
    WebhookMethod,
} from './types'

export const HOOK_TYPES = [
    'notification',
    'webhook',
    'download',
    'bitTorrent',
    'aiSummary',
    'regular',
] as const satisfies readonly HookType[]

export const HOOK_LOG_TYPES = ['notification', 'webhook'] as const satisfies readonly HookLogType[]

export const HOOK_LOG_STATUSES = ['success', 'fail', 'unknown'] as const satisfies readonly HookLogStatus[]

export const WEBHOOK_METHODS = [
    'GET',
    'DELETE',
    'HEAD',
    'OPTIONS',
    'POST',
    'PUT',
    'PATCH',
    'PURGE',
    'LINK',
    'UNLINK',
] as const satisfies readonly WebhookMethod[]

export const AI_ACTIONS = ['summary', 'generateCategory'] as const satisfies readonly AIAction[]

export const AI_CONTENT_TYPES = ['text', 'html'] as const satisfies readonly AIContentType[]

export const AI_RESPONSE_FORMATS = ['text', 'json_object', 'json_schema'] as const satisfies readonly AIResponseFormat[]

export const BIT_TORRENT_TYPES = ['qBittorrent'] as const satisfies readonly BitTorrentType[]

export const DEFAULT_FILTER_LIMIT = 20
export const MAX_FILTER_LIMIT = 1000
export const DEFAULT_ARTICLE_SAVE_DAYS = 90
export const MAX_FILTER_TIME_SECONDS = DEFAULT_ARTICLE_SAVE_DAYS * 24 * 60 * 60

export const FILTER_FIELDS = [
    'link',
    'title',
    'content',
    'summary',
    'author',
    'categories',
    'enclosureUrl',
    'enclosureType',
    'enclosureLength',
] as const

export const FILTER_OUT_FIELDS = [
    'link',
    'title',
    'content',
    'summary',
    'author',
    'categories',
    'enclosureUrl',
    'enclosureType',
] as const
