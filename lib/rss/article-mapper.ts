/**
 * RSS 条目 → 待入库文章映射（对齐旧版 rssItemToArticle 语义）
 *
 * - link 兜底：guid 为 URL 时优先使用 guid 作为 link
 * - enclosure 兜底：torrent 链接自动补充 application/x-bittorrent 附件
 * - enclosureLength 字符串 → number
 */

import type { ArticleInput, RssItem } from './types'
import { isHttpUrl } from './parser'

/**
 * 映射 RSS 条目为待入库文章数据
 *
 * @param item 规范化后的条目（guid 已生成）
 * @param channelAuthor 频道级作者（条目缺失作者时兜底）
 */
export function rssItemToArticleInput(item: RssItem, channelAuthor?: string | null): ArticleInput {
    const { guid } = item

    // link 兜底：guid 为 URL 时作为链接（对齐旧版）
    let link: string | null = null
    if (isHttpUrl(item.link)) {
        link = item.link
    } else if (isHttpUrl(guid)) {
        link = guid
    }

    // enclosure 解析：item.enclosure 优先，torrent 链接兜底（如 nyaa.si）
    let enclosure = item.enclosure
    if (!enclosure && link && /\.torrent$/i.test(link)) {
        enclosure = {
            url: link,
            type: 'application/x-bittorrent',
        }
    }

    let enclosureUrl: string | null = null
    let enclosureType: string | null = null
    let enclosureLength: number | null = null
    if (enclosure?.url) {
        // URL 规范化（如 bangumi.moe 的 URL 编码问题）；仅接受 http(s)/magnet，其它协议丢弃
        if (isHttpUrl(enclosure.url)) {
            try {
                enclosureUrl = new URL(enclosure.url).toString()
            } catch {
                enclosureUrl = enclosure.url
            }
        } else if (/^magnet:/i.test(enclosure.url)) {
            enclosureUrl = enclosure.url
        }
        if (enclosureUrl) {
            enclosureType = enclosure.type ?? null
            const length = enclosure.length
            if (typeof length === 'string' && length.trim()) {
                enclosureLength = Number(length)
            } else if (typeof length === 'number') {
                enclosureLength = length
            }
        }
    }

    return {
        guid,
        link,
        title: item.title ?? null,
        content: item.content ?? null,
        contentSnippet: item.contentSnippet ?? null,
        summary: item.summary ?? null,
        pubDate: item.pubDate ?? null,
        author: item.author ?? channelAuthor ?? null,
        categories: item.categories ?? null,
        enclosureUrl,
        enclosureType,
        enclosureLength,
    }
}
