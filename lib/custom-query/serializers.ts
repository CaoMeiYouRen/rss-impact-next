/**
 * 自定义查询 RSS 2.0 / Atom / JSON Feed 序列化
 *
 * 精确对齐旧版响应 Content-Type：
 * - rss2.0 / atom: application/xml; charset=UTF-8
 * - json: application/feed+json; charset=UTF-8
 */
import type { CustomQueryData } from './data-item'
import type { CustomQueryFormat } from './constants'

export interface SerializedFeed {
    headers: { 'Content-Type': string }
    body: string
}

const SITE_DESC_SUFFIX = ' - Power by RssImpact(https://github.com/CaoMeiYouRen/rss-impact-server)'
const DEFAULT_LINK = 'https://github.com/CaoMeiYouRen/rss-impact-server'

function textOf(value: unknown): string {
    if (value === null || value === undefined) {
        return ''
    }
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') {
        return String(value)
    }
    try {
        return JSON.stringify(value) ?? ''
    } catch {
        return ''
    }
}

function firstText(...values: (string | null | undefined)[]): string {
    for (const value of values) {
        if (typeof value === 'string' && value.length > 0) {
            return value
        }
    }
    return ''
}

/** 去除 XML 1.0 不允许的控制字符（保留 tab/LF/CR 与合法 Unicode 范围） */
export function stripInvalidXmlChars(value: string): string {
    let result = ''
    for (const char of value) {
        const code = char.codePointAt(0) ?? 0
        const allowed = code === 0x9 || code === 0xA || code === 0xD
            || (code >= 0x20 && code <= 0xD7FF)
            || (code >= 0xE000 && code <= 0xFFFD)
            || (code >= 0x10000 && code <= 0x10FFFF)
        if (allowed) {
            result += char
        }
    }
    return result
}

function escapeXml(value: unknown): string {
    return stripInvalidXmlChars(textOf(value))
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;')
}

function cdata(value: unknown): string {
    return `<![CDATA[${stripInvalidXmlChars(textOf(value)).replace(/]]>/g, ']]]]><![CDATA[>')}]]>`
}

function rssItem(item: CustomQueryData['item'][number]): string {
    const lines: string[] = ['    <item>']
    lines.push(`      <title>${escapeXml(item.title)}</title>`)
    if (item.link) {
        lines.push(`      <link>${escapeXml(item.link)}</link>`)
    }
    lines.push(`      <description>${cdata(firstText(item.description, item.title))}</description>`)
    if (item.content?.html) {
        lines.push(`      <content:encoded>${cdata(item.content.html)}</content:encoded>`)
    }
    if (item.pubDate) {
        lines.push(`      <pubDate>${escapeXml(new Date(item.pubDate).toUTCString())}</pubDate>`)
    }
    lines.push(`      <guid isPermaLink="false">${escapeXml(firstText(item.guid, item.id, item.link, item.title))}</guid>`)
    if (item.author) {
        lines.push(`      <author>${escapeXml(item.author)}</author>`)
    }
    for (const category of item.category ?? []) {
        lines.push(`      <category>${escapeXml(category)}</category>`)
    }
    if (item.enclosure_url) {
        const attrs = [`url="${escapeXml(item.enclosure_url)}"`]
        if (item.enclosure_type) {
            attrs.push(`type="${escapeXml(item.enclosure_type)}"`)
        }
        if (typeof item.enclosure_length === 'number') {
            attrs.push(`length="${item.enclosure_length}"`)
        }
        lines.push(`      <enclosure ${attrs.join(' ')} />`)
    }
    lines.push('    </item>')
    return lines.join('\n')
}

export function serializeRssFeed(data: CustomQueryData): string {
    const link = firstText(data.link, DEFAULT_LINK)
    const lines: string[] = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:atom="http://www.w3.org/2005/Atom">',
        '  <channel>',
        `    <title>${escapeXml(firstText(data.title, 'RssImpact'))}</title>`,
        `    <link>${escapeXml(link)}</link>`,
        `    <atom:link href="${escapeXml(link)}" rel="self" type="application/rss+xml" />`,
        `    <description>${escapeXml(`${firstText(data.description, data.title)}${SITE_DESC_SUFFIX}`)}</description>`,
        '    <language>zh-cn</language>',
    ]
    if (data.lastBuildDate) {
        const date = new Date(data.lastBuildDate)
        if (!Number.isNaN(date.getTime())) {
            lines.push(`    <lastBuildDate>${date.toUTCString()}</lastBuildDate>`)
        }
    }
    if (data.ttl) {
        lines.push(`    <ttl>${data.ttl}</ttl>`)
    }
    for (const item of data.item ?? []) {
        lines.push(rssItem(item))
    }
    lines.push('  </channel>', '</rss>')
    return lines.join('\n')
}

function atomEntry(item: CustomQueryData['item'][number]): string {
    const lines: string[] = ['  <entry>']
    lines.push(`    <title>${escapeXml(item.title)}</title>`)
    if (item.link) {
        lines.push(`    <link href="${escapeXml(item.link)}" />`)
    }
    lines.push(`    <id>${escapeXml(firstText(item.guid, item.id, item.link, item.title))}</id>`)
    lines.push(`    <summary>${escapeXml(firstText(item.description, item.title))}</summary>`)
    if (item.content?.html) {
        lines.push(`    <content type="html">${escapeXml(item.content.html)}</content>`)
    }
    if (item.pubDate) {
        lines.push(`    <published>${escapeXml(new Date(item.pubDate).toISOString())}</published>`)
    }
    const updated = firstText(item.updated, item.pubDate, new Date().toISOString())
    lines.push(`    <updated>${escapeXml(new Date(updated).toISOString())}</updated>`)
    if (item.author) {
        lines.push(`    <author><name>${escapeXml(item.author)}</name></author>`)
    }
    for (const category of item.category ?? []) {
        lines.push(`    <category term="${escapeXml(category)}" />`)
    }
    if (item.enclosure_url) {
        const attrs = [`href="${escapeXml(item.enclosure_url)}"`, 'rel="enclosure"']
        if (item.enclosure_type) {
            attrs.push(`type="${escapeXml(item.enclosure_type)}"`)
        }
        if (typeof item.enclosure_length === 'number') {
            attrs.push(`length="${item.enclosure_length}"`)
        }
        lines.push(`    <link ${attrs.join(' ')} />`)
    }
    lines.push('  </entry>')
    return lines.join('\n')
}

export function serializeAtomFeed(data: CustomQueryData): string {
    const link = firstText(data.link, DEFAULT_LINK)
    const updatedDate = data.lastBuildDate ? new Date(data.lastBuildDate) : new Date()
    const updated = Number.isNaN(updatedDate.getTime()) ? new Date().toISOString() : updatedDate.toISOString()
    const lines: string[] = [
        '<?xml version="1.0" encoding="utf-8"?>',
        '<feed xmlns="http://www.w3.org/2005/Atom">',
        `  <id>${escapeXml(firstText(data.link, DEFAULT_LINK))}</id>`,
        `  <title>${escapeXml(firstText(data.title, 'RssImpact'))}</title>`,
        `  <link href="${escapeXml(link)}" />`,
        `  <subtitle>${escapeXml(`${firstText(data.description, data.title)}${SITE_DESC_SUFFIX}`)}</subtitle>`,
        `  <updated>${updated}</updated>`,
    ]
    if (data.author) {
        lines.push(`  <author><name>${escapeXml(data.author)}</name></author>`)
    }
    for (const item of data.item ?? []) {
        lines.push(atomEntry(item))
    }
    lines.push('</feed>')
    return lines.join('\n')
}

export function serializeJsonFeed(data: CustomQueryData): string {
    const link = firstText(data.link, DEFAULT_LINK)
    const feed = {
        version: 'https://jsonfeed.org/version/1.1',
        title: firstText(data.title, 'RssImpact'),
        home_page_url: link,
        description: `${firstText(data.description, data.title)}${SITE_DESC_SUFFIX}`,
        language: 'zh-cn',
        authors: data.author ? [{ name: data.author }] : undefined,
        items: (data.item ?? []).map((item) => ({
            id: firstText(item.guid, item.id, item.link, item.title),
            url: item.link ?? undefined,
            title: item.title,
            summary: firstText(item.description, item.title),
            content_html: item.content?.html,
            content_text: item.content?.text,
            date_published: item.pubDate ? new Date(item.pubDate).toISOString() : undefined,
            date_modified: item.updated ? new Date(item.updated).toISOString() : undefined,
            authors: item.author ? [{ name: item.author }] : undefined,
            tags: item.category ?? undefined,
            attachments: item.enclosure_url
                ? [{
                    url: item.enclosure_url,
                    mime_type: item.enclosure_type ?? undefined,
                    size_in_bytes: item.enclosure_length ?? undefined,
                }]
                : undefined,
        })),
    }
    return JSON.stringify(feed)
}

export function serializeCustomQueryFeed(format: CustomQueryFormat, data: CustomQueryData): SerializedFeed {
    switch (format) {
        case 'json':
            return {
                headers: { 'Content-Type': 'application/feed+json; charset=UTF-8' },
                body: serializeJsonFeed(data),
            }
        case 'atom':
            return {
                headers: { 'Content-Type': 'application/xml; charset=UTF-8' },
                body: serializeAtomFeed(data),
            }
        case 'rss2.0':
        default:
            return {
                headers: { 'Content-Type': 'application/xml; charset=UTF-8' },
                body: serializeRssFeed(data),
            }
    }
}
