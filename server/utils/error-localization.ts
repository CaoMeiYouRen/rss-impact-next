/**
 * API 错误消息本地化（Accept-Language，默认 zh-CN 兼容）
 *
 * - 支持 zh-CN/en-US；按 Accept-Language 权重选择，未匹配回退中文
 * - 仅本地化 message / 校验错误 message，保留统一 envelope 与数值 code
 * - 未知中文消息在英文环境回退为按状态码的英文通用文案，避免中文泄漏
 */

export type ApiErrorLocale = 'zh-CN' | 'en-US'

interface LocalizedText {
    zh: string
    en: string
}

const STATUS_MESSAGES: Record<number, LocalizedText> = {
    '400': { zh: '请求参数错误', en: 'Invalid request parameters' },
    '401': { zh: '未认证，请先登录', en: 'Unauthorized. Please sign in first.' },
    '403': { zh: '无权限访问此资源', en: 'You do not have permission to access this resource.' },
    '404': { zh: '资源不存在', en: 'Resource not found' },
    '409': { zh: '资源已存在', en: 'Resource already exists' },
    '413': { zh: '请求体过大', en: 'Request payload too large' },
    '429': { zh: '请求过于频繁，请稍后再试', en: 'Too many requests. Please try again later.' },
    '500': { zh: '服务内部错误', en: 'Internal server error' },
    '503': { zh: '服务暂不可用', en: 'Service unavailable' },
}

const VALIDATION_MESSAGES: LocalizedText = { zh: '参数验证失败', en: 'Validation failed' }

const MESSAGE_EN_MAP: Record<string, string> = {
    '未认证，请先登录': 'Unauthorized. Please sign in first.',
    无权限访问此资源: 'You do not have permission to access this resource.',
    资源不存在: 'Resource not found',
    资源已存在: 'Resource already exists',
    服务内部错误: 'Internal server error',
    请求参数错误: 'Invalid request parameters',
    '请求过于频繁，请稍后再试': 'Too many requests. Please try again later.',
    请求体过大: 'Request payload too large',
    参数验证失败: 'Validation failed',
    请求数据解析失败: 'Failed to parse request data',
    请求失败: 'Request failed',
    '无效的 Id': 'Invalid ID',
    '错误的 key，没有权限访问！': 'Invalid key. Access denied.',
    '抓取失败，请稍后重试': 'Fetch failed. Please try again later.',
    无法获取订阅源: 'Unable to fetch the feed',
    订阅源体积超过限制: 'Feed exceeds the size limit',
    无法解析订阅源: 'Unable to parse the feed',
    代理配置不存在: 'Proxy configuration not found',
    分类不存在: 'Category not found',
    订阅源不存在: 'Feed not found',
    文章不存在: 'Article not found',
    'Hook 不存在': 'Hook not found',
    'Hook 日志不存在': 'Hook log not found',
    自定义查询不存在: 'Custom query not found',
    同名分类已存在: 'A category with this name already exists',
    同名代理配置已存在: 'A proxy configuration with this name already exists',
    '相同 URL 的订阅源已存在': 'A feed with the same URL already exists',
    '相同 URL 的订阅源': 'A feed with the same URL already exists',
    关联订阅不存在: 'Related feed not found',
    查询范围为指定分类时必须选择至少一个分类: 'At least one category must be selected for category scope',
    查询范围为指定订阅时必须选择至少一个订阅: 'At least one feed must be selected for feed scope',
    '指定订阅时必须要选择订阅！': 'Please select at least one feed',
    '指定分类时必须要选择分类！': 'Please select at least one category',
    代理地址不安全或不可用: 'Proxy address is unsafe or unavailable',
    'OPML 内容为空': 'OPML content is empty',
    'OPML 文件格式无效': 'Invalid OPML format',
    'OPML 分类嵌套层级过深': 'OPML category nesting is too deep',
    '缺少 opml 根节点': 'Missing OPML root element',
    '缺少 body 节点': 'Missing OPML body element',
    'OPML 订阅源数量超过限制（最多 2000 条）': 'OPML feed count exceeds the limit (maximum 2000)',
    服务异常: 'Service error',
    '仅支持不含凭据的 http/https URL': 'Only credential-free http/https URLs are supported',
    '仅支持不含凭据的 http/https/socks/socks5 代理 URL': 'Only credential-free http/https/socks/socks5 proxy URLs are supported',
    'URL 不能为空': 'URL is required',
    'URL 过长': 'URL is too long',
    'Hook 名称不能为空': 'Hook name is required',
    'API Key 不能为空': 'API key is required',
    跨站请求被拒绝: 'Cross-site request rejected',
    无效的请求来源: 'Invalid request origin',
    'Service Unavailable - Health check not configured': 'Service Unavailable - Health check not configured',
    Unauthorized: 'Unauthorized',
    邮箱已存在: 'Email already exists',
    邮箱格式不正确: 'Invalid email format',
    名称不能为空: 'Name is required',
    '名称不能超过 100 个字符': 'Name must be 100 characters or fewer',
    '密码至少 8 个字符': 'Password must be at least 8 characters',
    密码过长: 'Password is too long',
    不能删除当前登录用户: 'Cannot delete the currently signed-in user',
    不能删除最后一个管理员: 'Cannot delete the last administrator',
    不能移除最后一个管理员: 'Cannot remove the last administrator',
    '仅 SQLite 数据库支持 VACUUM': 'VACUUM is only supported for SQLite databases',
    日期格式无效: 'Invalid date format',
    开始日期不能晚于结束日期: 'Start date must not be after end date',
    '重新统计天数必须在 1-365 之间': 'Recount days must be between 1 and 365',
    至少提供一个待更新字段: 'At least one field must be provided',
}

const MESSAGE_ZH_MAP: Record<string, string> = {
    Unauthorized: '未认证，请先登录',
    'Service Unavailable - Health check not configured': '服务暂不可用（健康检查未配置）',
}

const RESOURCE_EN: Record<string, string> = {
    资源: 'Resource',
    分类: 'Category',
    订阅源: 'Feed',
    文章: 'Article',
    代理配置: 'Proxy configuration',
    Hook: 'Hook',
    'Hook 日志': 'Hook log',
    自定义查询: 'Custom query',
    用户: 'User',
    会话: 'Session',
    同名分类: 'A category with the same name',
    同名代理配置: 'A proxy configuration with the same name',
}

/** 解析 Accept-Language 为受支持 locale；缺省或无法匹配回退 zh-CN */
export function resolveApiErrorLocale(acceptLanguage?: string | null): ApiErrorLocale {
    if (!acceptLanguage) {
        return 'zh-CN'
    }
    const entries = acceptLanguage
        .split(',')
        .map((part, index) => {
            const [rawTag, ...params] = part.trim().split(';')
            const tag = (rawTag ?? '').trim().toLowerCase()
            let quality = 1
            for (const param of params) {
                const match = /^\s*q=([0-9.]+)\s*$/i.exec(param)
                if (match) {
                    quality = Number(match[1])
                }
            }
            return { tag, quality: Number.isFinite(quality) ? quality : 0, index }
        })
        .filter((item) => item.tag && item.quality > 0)
        .sort((a, b) => b.quality - a.quality || a.index - b.index)

    for (const entry of entries) {
        if (!entry) {
            continue
        }
        if (entry.tag === 'en' || entry.tag.startsWith('en-')) {
            return 'en-US'
        }
        if (entry.tag === 'zh' || entry.tag.startsWith('zh-')) {
            return 'zh-CN'
        }
    }
    return 'zh-CN'
}

function statusDefault(statusCode: number, locale: ApiErrorLocale): string {
    const entry = STATUS_MESSAGES[statusCode]
        ?? (statusCode >= 500
            ? { zh: '服务内部错误', en: 'Internal server error' }
            : { zh: '请求参数错误', en: 'Invalid request parameters' })
    return locale === 'zh-CN' ? entry.zh : entry.en
}

function translateToEnglish(message: string): string | null {
    const trimmed = message.trim()
    if (MESSAGE_EN_MAP[trimmed]) {
        return MESSAGE_EN_MAP[trimmed]
    }
    const quotaMatch = /^订阅源数量超过上限（最多 (\d+) 个）$/u.exec(trimmed)
    if (quotaMatch) {
        return `Feed limit exceeded (maximum ${quotaMatch[1]} feeds)`
    }
    const notFoundMatch = /^(.+)不存在$/u.exec(trimmed)
    if (notFoundMatch) {
        const resource = RESOURCE_EN[notFoundMatch[1]!.trim()] ?? 'Resource'
        return `${resource} not found`
    }
    const conflictMatch = /^(.+)已存在$/u.exec(trimmed)
    if (conflictMatch) {
        const resource = RESOURCE_EN[conflictMatch[1]!.trim()]
        return resource ? `${resource} already exists` : 'Resource already exists'
    }
    return null
}

/**
 * 判断消息是否属于已登记的可安全展示文案（白名单）。
 * 未登记的错误消息（数据库/文件/第三方内部错误等）不得原样返回给客户端。
 */
export function isKnownApiErrorMessage(message: string | undefined): boolean {
    const trimmed = message?.trim()
    if (!trimmed) {
        return false
    }
    if (MESSAGE_EN_MAP[trimmed]) {
        return true
    }
    return /^订阅源数量超过上限（最多 \d+ 个）$/u.test(trimmed)
}

/** 本地化 API 错误 message；英文未知中文消息回退为状态码通用英文 */
export function localizeApiErrorMessage(message: string | undefined, statusCode: number, locale: ApiErrorLocale): string {
    if (locale === 'zh-CN') {
        if (!message?.trim()) {
            return statusDefault(statusCode, locale)
        }
        return MESSAGE_ZH_MAP[message.trim()] ?? message
    }
    if (message) {
        const translated = translateToEnglish(message)
        if (translated) {
            return translated
        }
    }
    return statusDefault(statusCode, locale)
}

export function getValidationErrorMessage(locale: ApiErrorLocale): string {
    return locale === 'zh-CN' ? VALIDATION_MESSAGES.zh : VALIDATION_MESSAGES.en
}

/** 本地化单条校验错误（Zod issue）；英文环境未知中文/默认消息回退英文 */
export function localizeValidationMessage(message: string | undefined, code: string | undefined, locale: ApiErrorLocale): string {
    if (locale === 'zh-CN') {
        return message?.trim() ? message : getValidationErrorMessage(locale)
    }
    if (message) {
        const translated = translateToEnglish(message)
        if (translated) {
            return translated
        }
    }
    const normalizedCode = (code ?? '').toLowerCase()
    if (normalizedCode.includes('too_small')) {
        return 'Value is too small'
    }
    if (normalizedCode.includes('too_big')) {
        return 'Value is too large'
    }
    if (normalizedCode.includes('invalid_type')) {
        return 'Invalid type'
    }
    if (normalizedCode.includes('invalid_value')) {
        return 'Invalid value'
    }
    if (normalizedCode.includes('invalid_format') || normalizedCode.includes('invalid_string')) {
        return 'Invalid format'
    }
    if (/[\u4E00-\u9FFF]/u.test(message ?? '')) {
        return 'Invalid value'
    }
    return message?.trim() ? message : 'Invalid value'
}
