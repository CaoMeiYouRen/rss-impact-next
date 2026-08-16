/**
 * RSS 采集与解析的类型定义（纯逻辑层，不依赖数据库）
 */

import type Parser from 'rss-parser'

/** rss-parser 原始条目（含自定义字段） */
export type RawItem = Parser.Item & Record<string, unknown>

/** rss-parser 原始输出（含自定义字段） */
export type RawFeed = Parser.Output<RawItem>

/** 附件信息（length 允许字符串：rss-parser 原样保留 XML 属性） */
export interface RssEnclosure {
    url: string
    length?: number | string
    type?: string
}

/** 规范化后的条目（guid 已由 normalizeGuid 生成） */
export interface RssItem {
    /** 唯一标识：URL（guid/id/link/comments）优先，内容哈希兜底 */
    guid: string
    link?: string | null
    title?: string | null
    /** 正文 HTML（content:encoded 优先） */
    content?: string | null
    /** 纯文本摘要 */
    contentSnippet?: string | null
    summary?: string | null
    /** 已通过校验的发布时间（未来/远古时间已归一化） */
    pubDate?: Date | null
    author?: string | null
    categories?: string[] | null
    enclosure?: RssEnclosure | null
}

/** 规范化后的订阅源解析结果 */
export interface ParsedFeed {
    title?: string | null
    description?: string | null
    link?: string | null
    imageUrl?: string | null
    author?: string | null
    items: RssItem[]
}

/** 全文抓取结果 */
export interface FullTextResult {
    /** 文章标题 */
    title?: string | null
    /** 提取并过滤后的正文 HTML */
    content?: string | null
    author?: string | null
    datePublished?: string | null
    excerpt?: string | null
}

/** 待入库的文章数据（与 Article 实体字段对齐，但不依赖实体类） */
export interface ArticleInput {
    guid: string
    link?: string | null
    title?: string | null
    content?: string | null
    contentSnippet?: string | null
    summary?: string | null
    pubDate?: Date | null
    author?: string | null
    categories?: string[] | null
    enclosureUrl?: string | null
    enclosureType?: string | null
    enclosureLength?: number | null
}
