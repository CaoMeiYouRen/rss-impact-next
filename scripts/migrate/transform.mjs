/**
 * 旧库行 → 新版行转换（纯函数，便于单测）。
 * 不读取/输出任何凭据值；报告只记录原因与计数。
 */
import {
    AUTH0_PROVIDER_DEFAULT,
    CUSTOM_QUERY_FORMATS,
    CUSTOM_QUERY_SCOPES,
    DEFAULT_CRON,
    HOOK_LOG_STATUSES,
    HOOK_LOG_TYPES,
    HOOK_TYPES,
    LOG_SAVE_MAX_BYTES,
    REDACTED_VALUE,
    RESOURCE_STATUSES,
    RSS_CRON_KEYS,
    SENSITIVE_KEY_PATTERN,
} from './constants.mjs'

function isPlainObject(value) {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function normalizeKey(key) {
    return String(key).replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase()
}

export function isSensitiveKey(key) {
    return SENSITIVE_KEY_PATTERN.test(normalizeKey(key))
}

/** 递归脱敏旧日志 data/headers，并截断超长 JSON 文本（与新版 HookLog 保留策略一致） */
export function sanitizeLogValue(value) {
    const seen = new WeakSet()
    const walk = (input) => {
        if (Array.isArray(input)) {
            return input.map((item) => walk(item))
        }
        if (isPlainObject(input)) {
            if (seen.has(input)) {
                return REDACTED_VALUE
            }
            seen.add(input)
            const result = {}
            for (const [key, item] of Object.entries(input)) {
                result[key] = isSensitiveKey(key) ? REDACTED_VALUE : walk(item)
            }
            return result
        }
        if (typeof input === 'string') {
            return input.replace(/([?&](?:token|key|secret|password|passwd|pwd|auth|api_key|access_token|refresh_token)=)[^&#\s]*/giu, '$1[REDACTED]')
        }
        return input
    }
    const redacted = walk(value)
    let serialized
    try {
        serialized = JSON.stringify(redacted)
    } catch {
        return REDACTED_VALUE
    }
    if (typeof serialized !== 'string') {
        return null
    }
    if (Buffer.byteLength(serialized, 'utf8') > LOG_SAVE_MAX_BYTES) {
        return { truncated: true, preview: serialized.slice(0, 1024) }
    }
    return redacted
}

export function parseJsonObject(value, fallback = {}) {
    if (value === null || value === undefined || value === '') {
        return { value: fallback, ok: true }
    }
    if (isPlainObject(value)) {
        return { value, ok: true }
    }
    try {
        const parsed = JSON.parse(String(value))
        return isPlainObject(parsed) ? { value: parsed, ok: true } : { value: fallback, ok: false }
    } catch {
        return { value: fallback, ok: false }
    }
}

export function parseJsonArray(value, fallback = []) {
    if (value === null || value === undefined || value === '') {
        return { value: fallback, ok: true }
    }
    if (Array.isArray(value)) {
        return { value, ok: true }
    }
    try {
        const parsed = JSON.parse(String(value))
        return Array.isArray(parsed) ? { value: parsed, ok: true } : { value: fallback, ok: false }
    } catch {
        return { value: fallback, ok: false }
    }
}

function toId(value) {
    if (value === null || value === undefined || value === '') {
        return null
    }
    return String(value)
}

function toBool(value, fallback = false) {
    if (value === null || value === undefined) {
        return fallback
    }
    if (typeof value === 'boolean') {
        return value
    }
    if (typeof value === 'number') {
        return value !== 0
    }
    const text = String(value).trim().toLowerCase()
    if (text === '1' || text === 'true' || text === 't' || text === 'yes') {
        return true
    }
    if (text === '0' || text === 'false' || text === 'f' || text === 'no') {
        return false
    }
    return fallback
}

function toInt(value, fallback = 0) {
    if (value === null || value === undefined || value === '') {
        return fallback
    }
    const parsed = Number(value)
    return Number.isFinite(parsed) ? Math.trunc(parsed) : fallback
}

function toNullableInt(value) {
    if (value === null || value === undefined || value === '') {
        return null
    }
    const parsed = Number(value)
    return Number.isFinite(parsed) ? Math.trunc(parsed) : null
}

function pad2(value) {
    return String(value).padStart(2, '0')
}

/** 统一为 `YYYY-MM-DD HH:mm:ss.SSS`（UTC，SQLite/PG/MySQL DATETIME 均可接受） */
function formatUtcDate(date) {
    return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())} ${pad2(date.getUTCHours())}:${pad2(date.getUTCMinutes())}:${pad2(date.getUTCSeconds())}.${String(date.getUTCMilliseconds()).padStart(3, '0')}`
}

function toDateValue(value) {
    if (value === null || value === undefined || value === '') {
        return null
    }
    if (value instanceof Date) {
        return Number.isNaN(value.getTime()) ? null : formatUtcDate(value)
    }
    const text = String(value).trim()
    if (/^\d{4}-\d{2}-\d{2}T/u.test(text)) {
        const parsed = new Date(text)
        if (!Number.isNaN(parsed.getTime())) {
            return formatUtcDate(parsed)
        }
    }
    return text
}

/** 目标 created_at/updated_at 为 NOT NULL：旧数据缺失时使用迁移时间兜底 */
function toRequiredDate(value) {
    return toDateValue(value) ?? formatUtcDate(new Date())
}

function toText(value, fallback = null) {
    if (value === null || value === undefined) {
        return fallback
    }
    return String(value)
}

/** 旧版 roles（simple-array 逗号分隔）→ 新版单角色；demo 用户跳过 */
export function mapLegacyUser(row, auth0ProviderId = AUTH0_PROVIDER_DEFAULT) {
    const roles = String(row.roles ?? '')
        .split(',')
        .map((role) => role.trim().toLowerCase())
        .filter(Boolean)
    if (roles.includes('demo')) {
        return { skip: 'demo_user_skipped' }
    }
    const role = roles.includes('admin') ? 'admin' : 'user'
    const id = toId(row.id)
    if (!id || !row.email) {
        return { skip: 'user_missing_required_fields' }
    }
    const email = String(row.email).trim().toLowerCase()
    const name = toText(row.username)?.trim() || email.split('@')[0] || 'User'
    const auth0Id = toText(row.auth0Id)?.trim() || null
    const warnings = ['legacy_password_hash_not_migrated']
    if (toText(row.accessToken)?.trim()) {
        warnings.push('legacy_access_token_not_migrated')
    }
    return {
        user: {
            id,
            created_at: toRequiredDate(row.createdAt),
            updated_at: toRequiredDate(row.updatedAt),
            email,
            password: null,
            name,
            role,
            email_verified: toBool(row.emailVerified, false),
            image: toText(row.avatar),
        },
        auth0Account: auth0Id
            ? {
                id: `legacy-auth0-${id}`.slice(0, 255),
                created_at: toRequiredDate(row.createdAt),
                updated_at: toRequiredDate(row.updatedAt),
                account_id: auth0Id,
                provider_id: auth0ProviderId || AUTH0_PROVIDER_DEFAULT,
                user_id: id,
                access_token: null,
                refresh_token: null,
                id_token: null,
                access_token_expires_at: null,
                refresh_token_expires_at: null,
                scope: null,
                password: null,
            }
            : null,
        warnings,
    }
}

export function mapLegacyCategory(row) {
    const id = toId(row.id)
    const userId = toId(row.userId)
    if (!id || !userId || !row.name) {
        return { skip: 'category_missing_required_fields' }
    }
    return {
        row: {
            id,
            created_at: toRequiredDate(row.createdAt),
            updated_at: toRequiredDate(row.updatedAt),
            user_id: userId,
            name: String(row.name),
            description: toText(row.description),
        },
    }
}

export function mapLegacyProxyConfig(row) {
    const id = toId(row.id)
    const userId = toId(row.userId)
    const rawUrl = toText(row.url)?.trim()
    if (!id || !userId || !row.name || !rawUrl) {
        return { skip: 'proxy_missing_required_fields' }
    }
    let parsed
    try {
        parsed = new URL(rawUrl)
    } catch {
        return { skip: 'proxy_invalid_url' }
    }
    if (!['http:', 'https:', 'socks:', 'socks5:'].includes(parsed.protocol)) {
        return { skip: 'proxy_unsupported_protocol' }
    }
    if (parsed.username || parsed.password) {
        // 新版禁止代理 URL 内嵌凭据，避免明文凭据进入新库；需人工重新配置
        return { skip: 'proxy_credentials_require_manual_setup' }
    }
    return {
        row: {
            id,
            created_at: toRequiredDate(row.createdAt),
            updated_at: toRequiredDate(row.updatedAt),
            user_id: userId,
            name: String(row.name),
            url: rawUrl,
        },
    }
}

export function mapLegacyFeed(row, refs) {
    const id = toId(row.id)
    const userId = toId(row.userId)
    if (!id || !userId || !row.url) {
        return { skip: 'feed_missing_required_fields' }
    }
    const warnings = []
    let cron = toText(row.cron)?.trim() || DEFAULT_CRON
    if (!RSS_CRON_KEYS.includes(cron)) {
        warnings.push('feed_unknown_cron_defaulted')
        cron = DEFAULT_CRON
    }
    let categoryId = toId(row.categoryId)
    if (categoryId && !refs.categories.has(categoryId)) {
        warnings.push('feed_missing_category_nulled')
        categoryId = null
    }
    let proxyConfigId = toId(row.proxyConfigId)
    if (proxyConfigId && !refs.proxyConfigs.has(proxyConfigId)) {
        warnings.push('feed_missing_proxy_nulled')
        proxyConfigId = null
    }
    return {
        row: {
            id,
            created_at: toRequiredDate(row.createdAt),
            updated_at: toRequiredDate(row.updatedAt),
            user_id: userId,
            url: String(row.url),
            title: toText(row.title, '') ?? '',
            description: toText(row.description),
            image_url: toText(row.imageUrl),
            cron,
            is_enabled: toBool(row.isEnabled, true),
            category_id: categoryId,
            is_full_text: toBool(row.isFullText, false),
            proxy_config_id: proxyConfigId,
            max_retries: toInt(row.maxRetries, 0),
            last_fetched_at: null,
            last_error_at: null,
            last_error_message: null,
        },
        warnings,
    }
}

export function mapLegacyArticle(row, refs) {
    const id = toId(row.id)
    const userId = toId(row.userId)
    if (!id || !userId || !row.guid) {
        return { skip: 'article_missing_required_fields' }
    }
    const warnings = []
    let feedId = toId(row.feedId)
    if (feedId && !refs.feeds.has(feedId)) {
        warnings.push('article_missing_feed_nulled')
        feedId = null
    }
    const categories = parseJsonArray(row.categories, [])
    if (!categories.ok) {
        warnings.push('article_categories_invalid_json')
    }
    return {
        row: {
            id,
            created_at: toRequiredDate(row.createdAt),
            updated_at: toRequiredDate(row.updatedAt),
            user_id: userId,
            feed_id: feedId,
            guid: String(row.guid),
            link: toText(row.link),
            title: toText(row.title),
            content: toText(row.content),
            content_snippet: toText(row.contentSnippet),
            summary: toText(row.summary),
            ai_summary: toText(row.aiSummary),
            pub_date: toDateValue(row.pubDate),
            author: toText(row.author),
            categories: JSON.stringify(categories.value.filter((item) => typeof item === 'string')),
            enclosure_url: toText(row.enclosureUrl),
            enclosure_type: toText(row.enclosureType),
            enclosure_length: toNullableInt(row.enclosureLength),
            is_read: false,
        },
        warnings,
    }
}

export function mapLegacyHook(row, refs) {
    const id = toId(row.id)
    const userId = toId(row.userId)
    if (!id || !userId || !row.name) {
        return { skip: 'hook_missing_required_fields' }
    }
    const type = toText(row.type)?.trim()
    if (!HOOK_TYPES.includes(type)) {
        return { skip: 'hook_unknown_type' }
    }
    const warnings = []
    const config = parseJsonObject(row.config, {})
    if (!config.ok) {
        warnings.push('hook_config_invalid_json')
    }
    const filter = parseJsonObject(row.filter, {})
    if (!filter.ok) {
        warnings.push('hook_filter_invalid_json')
    }
    const filterout = parseJsonObject(row.filterout, {})
    if (!filterout.ok) {
        warnings.push('hook_filterout_invalid_json')
    }
    let proxyConfigId = toId(row.proxyConfigId)
    if (proxyConfigId && !refs.proxyConfigs.has(proxyConfigId)) {
        warnings.push('hook_missing_proxy_nulled')
        proxyConfigId = null
    }
    return {
        row: {
            id,
            created_at: toRequiredDate(row.createdAt),
            updated_at: toRequiredDate(row.updatedAt),
            user_id: userId,
            name: String(row.name),
            type,
            config: JSON.stringify(config.value),
            filter: JSON.stringify(filter.value),
            filterout: JSON.stringify(filterout.value),
            is_reversed: toBool(row.isReversed, false),
            proxy_config_id: proxyConfigId,
        },
        warnings,
    }
}

export function mapLegacyCustomQuery(row) {
    const id = toId(row.id)
    const userId = toId(row.userId)
    if (!id || !userId || !row.name) {
        return { skip: 'custom_query_missing_required_fields' }
    }
    const warnings = []
    const scopeRaw = toText(row.scope, 'all')?.trim() || 'all'
    const scope = CUSTOM_QUERY_SCOPES.includes(scopeRaw) ? scopeRaw : 'all'
    if (scope !== scopeRaw) {
        warnings.push('custom_query_unknown_scope_defaulted')
    }
    const formatRaw = toText(row.format, 'rss2.0')?.trim() || 'rss2.0'
    const format = CUSTOM_QUERY_FORMATS.includes(formatRaw) ? formatRaw : 'rss2.0'
    if (format !== formatRaw) {
        warnings.push('custom_query_unknown_format_defaulted')
    }
    const filter = parseJsonObject(row.filter, {})
    if (!filter.ok) {
        warnings.push('custom_query_filter_invalid_json')
    }
    const filterout = parseJsonObject(row.filterout, {})
    if (!filterout.ok) {
        warnings.push('custom_query_filterout_invalid_json')
    }
    const key = toText(row.key)?.trim() || null
    return {
        row: {
            id,
            created_at: toRequiredDate(row.createdAt),
            updated_at: toRequiredDate(row.updatedAt),
            user_id: userId,
            name: String(row.name),
            scope,
            format,
            use_ai_summary: toBool(row.useAiSummary, false),
            append_ai_summary: toBool(row.appendAiSummary, false),
            key,
            filter: JSON.stringify(filter.value),
            filterout: JSON.stringify(filterout.value),
        },
        warnings,
    }
}

export function mapLegacyResource(row) {
    const id = toId(row.id)
    const userId = toId(row.userId)
    if (!id || !userId || !row.url || !row.hash || !row.status) {
        return { skip: 'resource_missing_required_fields' }
    }
    const warnings = []
    let status = String(row.status).trim()
    if (!RESOURCE_STATUSES.includes(status)) {
        warnings.push('resource_unknown_status_defaulted')
        status = 'unknown'
    }
    return {
        row: {
            id,
            created_at: toRequiredDate(row.createdAt),
            updated_at: toRequiredDate(row.updatedAt),
            user_id: userId,
            url: String(row.url),
            name: toText(row.name),
            path: toText(row.path),
            type: toText(row.type),
            size: toNullableInt(row.size),
            hash: String(row.hash),
            status,
        },
        warnings,
    }
}

export function mapLegacyDailyCount(row) {
    const id = toId(row.id)
    if (!id || !row.date) {
        return { skip: 'daily_count_missing_required_fields' }
    }
    return {
        row: {
            id,
            created_at: toRequiredDate(row.createdAt),
            updated_at: toRequiredDate(row.updatedAt),
            date: String(row.date),
            raw_date: toDateValue(row.rawDate),
            article_count: toInt(row.articleCount, 0),
            resource_count: toInt(row.resourceCount, 0),
            webhook_log_count: toInt(row.webhookLogCount, 0),
            feed_count: toInt(row.feedCount, 0),
            category_count: toInt(row.categoryCount, 0),
            hook_count: toInt(row.hookCount, 0),
            custom_query_count: toInt(row.customQueryCount, 0),
            proxy_config_count: toInt(row.proxyConfigCount, 0),
            user_count: toInt(row.userCount, 0),
        },
    }
}

export function mapLegacyHookLog(row, refs) {
    const id = toId(row.id)
    const userId = toId(row.userId)
    if (!id || !userId) {
        return { skip: 'hook_log_missing_required_fields' }
    }
    const warnings = []
    const type = toText(row.type)?.trim()
    if (!HOOK_LOG_TYPES.includes(type)) {
        return { skip: 'hook_log_unknown_type' }
    }
    let status = toText(row.status)?.trim() || 'unknown'
    if (!HOOK_LOG_STATUSES.includes(status)) {
        warnings.push('hook_log_unknown_status_defaulted')
        status = 'unknown'
    }
    let hookId = toId(row.hookId)
    if (hookId && !refs.hooks.has(hookId)) {
        warnings.push('hook_log_missing_hook_nulled')
        hookId = null
    }
    let feedId = toId(row.feedId)
    if (feedId && !refs.feeds.has(feedId)) {
        warnings.push('hook_log_missing_feed_nulled')
        feedId = null
    }
    const data = parseJsonObject(row.data, null)
    if (row.data !== null && row.data !== undefined && row.data !== '' && !data.ok) {
        warnings.push('hook_log_data_invalid_json')
    }
    const headers = parseJsonObject(row.headers, null)
    if (row.headers !== null && row.headers !== undefined && row.headers !== '' && !headers.ok) {
        warnings.push('hook_log_headers_invalid_json')
    }
    return {
        row: {
            id,
            created_at: toRequiredDate(row.createdAt),
            updated_at: toRequiredDate(row.updatedAt),
            user_id: userId,
            hook_id: hookId,
            feed_id: feedId,
            type,
            status,
            status_code: toNullableInt(row.statusCode),
            status_text: toText(row.statusText),
            data: data.ok && data.value !== null ? JSON.stringify(sanitizeLogValue(data.value)) : null,
            headers: headers.ok && headers.value !== null ? JSON.stringify(sanitizeLogValue(headers.value)) : null,
            retry_count: 0,
        },
        warnings,
    }
}
