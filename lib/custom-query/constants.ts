/**
 * 自定义查询共享常量
 */

export const CUSTOM_QUERY_SCOPES = ['all', 'category', 'feed'] as const

export type CustomQueryScope = (typeof CUSTOM_QUERY_SCOPES)[number]

export const CUSTOM_QUERY_FORMATS = ['rss2.0', 'atom', 'json'] as const

export type CustomQueryFormat = (typeof CUSTOM_QUERY_FORMATS)[number]

export const CUSTOM_QUERY_KEY_PREFIX = 'custom-query-key'
