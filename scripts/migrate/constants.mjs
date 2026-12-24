/**
 * 旧库迁移常量与表映射（旧版 rss-impact-server TypeORM 默认命名 → 新版 snake_case）。
 * 仅用于离线迁移脚本与测试，不参与运行时。
 */

export const LEGACY_TABLES = {
    user: 'user',
    category: 'category',
    proxyConfig: 'proxy_config',
    feed: 'feed',
    article: 'article',
    hook: 'hook',
    customQuery: 'custom_query',
    resource: 'resource',
    dailyCount: 'daily_count',
    webhookLog: 'webhook_log',
    feedHooks: 'feed_hooks_hook',
    customQueryCategories: 'custom_query_categories_category',
    customQueryFeeds: 'custom_query_feeds_feed',
    webhookLogArticles: 'webhook_log_articles_article',
}

export const TARGET_TABLES = {
    user: 'user',
    account: 'account',
    category: 'category',
    proxyConfig: 'proxy_config',
    feed: 'feed',
    article: 'article',
    hook: 'hook',
    feedHooks: 'feed_hooks',
    customQuery: 'custom_query',
    customQueryCategories: 'category_custom_queries',
    customQueryFeeds: 'feed_custom_queries',
    resource: 'resource',
    dailyCount: 'daily_count',
    hookLog: 'hook_log',
    hookLogArticles: 'hook_log_articles',
}

export const HOOK_TYPES = ['notification', 'webhook', 'download', 'bitTorrent', 'aiSummary', 'regular']
export const HOOK_LOG_TYPES = ['notification', 'webhook']
export const HOOK_LOG_STATUSES = ['success', 'fail', 'unknown']
export const RESOURCE_STATUSES = ['success', 'fail', 'skip', 'unknown']
export const CUSTOM_QUERY_SCOPES = ['all', 'category', 'feed']
export const CUSTOM_QUERY_FORMATS = ['rss2.0', 'atom', 'json']
export const RSS_CRON_KEYS = [
    'EVERY_5_MINUTES',
    'EVERY_10_MINUTES',
    'EVERY_20_MINUTES',
    'EVERY_30_MINUTES',
    'EVERY_1_HOUR',
    'EVERY_2_HOURS',
    'EVERY_4_HOURS',
    'EVERY_6_HOURS',
    'EVERY_8_HOURS',
    'EVERY_12_HOURS',
    'EVERY_DAY',
    'EVERY_WEEK',
]
export const DEFAULT_CRON = 'EVERY_10_MINUTES'

export const SENSITIVE_KEY_PATTERN = /(?:^|[-_])(?:authorization|cookie|token|secret|password|passwd|key|pass|pwd|auth)(?:$|[-_])|(?:api|forward|private|access|secret|send)[-_]?key|(?:access|refresh|auth|api|session)[-_]?token|webhook/iu
export const REDACTED_VALUE = '[REDACTED]'
export const LOG_SAVE_MAX_BYTES = 8 * 1024

export const CUSTOM_QUERY_KEY_PREFIX = 'custom-query-key'
export const AUTH0_PROVIDER_DEFAULT = 'auth0'
export const CREDENTIAL_PROVIDER = 'credential'
