/**
 * RSS/Atom 解析与规范化（基于 rss-parser）
 *
 * - 解析 XML 为结构化数据
 * - 规范化 GUID：URL（guid/id/link/comments）优先，内容哈希兜底（防重复入库）
 * - 规范化发布时间：未来 5 分钟以上视为无效回退为当前时间，1970 之前视为无效置空
 */

import { createHash } from 'node:crypto'
import Parser from 'rss-parser'
import type { ParsedFeed, RawFeed, RawItem, RssItem } from './types'

/**
 * 单例解析器（rss-parser 实例可复用；content:encoded / dc:creator / atom author 均走默认字段映射）
 */
const parser = new Parser<Record<string, unknown>, RawItem>()

/** 是否 http/https URL */
export function isHttpUrl(value: unknown): value is string {
    return typeof value === 'string' && /^https?:\/\//.test(value)
}

/** 未来时间容差：超过当前时间 5 分钟以上认定为无效（对齐旧版逻辑） */
const FUTURE_TOLERANCE_MS = 5 * 60 * 1000

/** 单次解析最大条目数（防止超大 Feed 触发内存/写入放大） */
export const MAX_FEED_ITEMS = 1000

/**
 * 校验并归一化发布时间
 *
 * - 未来时间（超过当前时间 5 分钟以上）→ 回退为当前时间
 * - 1970-01-01 之前 → 置空
 * - 其他 → 原样返回
 */
export function normalizePubDate(pubDate?: Date | null): Date | null {
    if (!pubDate) {
        return null
    }
    const time = pubDate.getTime()
    if (Number.isNaN(time)) {
        return null
    }
    const now = Date.now()
    if (time > now + FUTURE_TOLERANCE_MS) {
        return new Date()
    }
    if (time < 0) {
        return null
    }
    return pubDate
}

/**
 * 生成内容哈希（防重复兜底标识）
 *
 * 当条目没有任何稳定 URL 标识时，以 标题+正文 的 sha1 作为 GUID，
 * 保证同一篇文章在多次抓取中可被去重（旧版 uuid 兜底会导致重复入库）。
 */
export function contentHash(item: RawItem): string {
    const raw = [item.title, item.content, item['content:encoded'], item.link]
        .filter((value): value is string => typeof value === 'string' && value.length > 0)
        .map((value) => value.trim())
        .join('|')
    return `hash:${createHash('sha1').update(raw).digest('hex')}`
}
/**
 * 规范化条目 GUID（对齐旧版 formatGuid 优先级，兜底改为内容哈希）
 *
 * 优先级：guid → id → link → comments（取首个 http/https URL），
 * 全部不可用则使用内容哈希。
 */
export function normalizeGuid(item: RawItem): string {
    for (const field of ['guid', 'id', 'link', 'comments'] as const) {
        if (isHttpUrl(item[field])) {
            return item[field]
        }
    }
    return contentHash(item)
}

/** 深度 trim 字符串字段（对齐旧版 deepTrim 对解析结果的清理） */
function trimStringFields(value: unknown): unknown {
    if (typeof value === 'string') {
        return value.trim()
    }
    if (Array.isArray(value)) {
        return value.map(trimStringFields)
    }
    if (value && typeof value === 'object') {
        const result: Record<string, unknown> = {}
        for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
            result[key] = trimStringFields(child)
        }
        return result
    }
    return value
}

/**
 * 解析 RSS/Atom XML 字符串并规范化
 *
 * @throws XML 非法或非 Feed 结构时抛出错误
 */
export async function parseFeed(xml: string): Promise<ParsedFeed> {
    const raw = await parser.parseString(xml)
    return normalizeFeed(raw)
}

/**
 * 取第一个非空字符串（用于收窄自定义字段的 unknown 类型）
 */
function firstString(...values: unknown[]): string | null {
    for (const value of values) {
        if (typeof value === 'string' && value.length > 0) {
            return value
        }
    }
    return null
}

/**
 * 规范化解析结果：trim 字符串、生成 GUID、归一化 pubDate、清理空字段
 */
export function normalizeFeed(raw: RawFeed): ParsedFeed {
    const trimmed = trimStringFields(raw) as RawFeed
    const items: RssItem[] = (trimmed.items ?? []).slice(0, MAX_FEED_ITEMS).map((item) => {
        const guid = normalizeGuid(item)
        const pubDateRaw = item.pubDate ?? item.isoDate
        return {
            guid,
            link: firstString(item.link),
            title: firstString(item.title),
            content: firstString(item['content:encoded'], item.content),
            contentSnippet: firstString(item['content:encodedSnippet'], item.contentSnippet),
            summary: firstString(item.summary),
            pubDate: normalizePubDate(pubDateRaw ? new Date(pubDateRaw) : null),
            author: firstString(item.author, item.creator),
            categories: Array.isArray(item.categories) && item.categories.length > 0 ? item.categories : null,
            enclosure: item.enclosure ?? null,
        }
    })
    const imageUrl = firstString(trimmed.image?.url)
    return {
        title: firstString(trimmed.title),
        description: firstString(trimmed.description),
        link: firstString(trimmed.link),
        imageUrl: imageUrl && isHttpUrl(imageUrl) ? imageUrl : null,
        author: firstString(trimmed.itunes?.author),
        items,
    }
}
