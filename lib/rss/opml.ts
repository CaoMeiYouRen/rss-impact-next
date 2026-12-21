/**
 * OPML 1.0/2.0 纯函数解析与序列化（不依赖数据库与网络）。
 */

import { JSDOM } from 'jsdom'

export interface OpmlFeedItem {
    title?: string
    xmlUrl: string
    htmlUrl?: string
    categoryName?: string
}

export interface ParsedOpml {
    title?: string
    items: OpmlFeedItem[]
}

export interface OpmlExportFeed {
    title: string
    url: string
    htmlUrl?: string | null
}

export interface OpmlExportGroup {
    name: string | null
    feeds: OpmlExportFeed[]
}

export class OpmlParseError extends Error {
    constructor(message = 'OPML 文件格式无效') {
        super(message)
        this.name = 'OpmlParseError'
    }
}

function escapeXml(value: string): string {
    return value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;')
}

/**
 * 解析 OPML XML：支持 `<outline xmlUrl>` 订阅与一层或多层分类 outline。
 * 没有 xmlUrl 的 outline 视为分类分组，其子 outline 继承该分类名。
 */
export function parseOpml(xml: string): ParsedOpml {
    if (!xml?.trim()) {
        throw new OpmlParseError('OPML 内容为空')
    }
    let dom: JSDOM
    try {
        dom = new JSDOM(xml, { contentType: 'text/xml' })
    } catch {
        throw new OpmlParseError()
    }
    const document = dom.window.document
    if (document.querySelector('parsererror')) {
        throw new OpmlParseError()
    }
    const opml = document.documentElement
    if (opml?.localName.toLowerCase() !== 'opml') {
        throw new OpmlParseError('缺少 opml 根节点')
    }
    const body = document.querySelector('body')
    if (!body) {
        throw new OpmlParseError('缺少 body 节点')
    }
    const headTitle = document.querySelector('head > title')?.textContent?.trim() || undefined
    const items: OpmlFeedItem[] = []

    const walk = (parent: Element, categoryName?: string, depth = 0): void => {
        if (depth > 6) {
            throw new OpmlParseError('OPML 分类嵌套层级过深')
        }
        for (const child of Array.from(parent.children)) {
            if (child.localName.toLowerCase() !== 'outline') {
                continue
            }
            const xmlUrl = child.getAttribute('xmlUrl') || child.getAttribute('xmlurl') || ''
            const text = (child.getAttribute('title') || child.getAttribute('text') || '').trim() || undefined
            if (xmlUrl) {
                if (items.length >= 2000) {
                    throw new OpmlParseError('OPML 订阅源数量超过限制（最多 2000 条）')
                }
                const htmlRaw = child.getAttribute('htmlUrl') ?? child.getAttribute('htmlurl')
                const htmlUrl = htmlRaw ? htmlRaw : undefined
                items.push({ title: text, xmlUrl: xmlUrl.trim(), htmlUrl, categoryName })
            } else {
                const nextCategory = text || categoryName
                walk(child, nextCategory, depth + 1)
            }
        }
    }
    walk(body)
    return { title: headTitle, items }
}

/** 序列化为 OPML 2.0 XML */
export function serializeOpml(groups: readonly OpmlExportGroup[], title = 'RSS Impact Subscriptions'): string {
    const lines: string[] = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<opml version="2.0">',
        '  <head>',
        `    <title>${escapeXml(title)}</title>`,
        '  </head>',
        '  <body>',
    ]
    const renderFeed = (feed: OpmlExportFeed, indent: string): void => {
        const attrs = [
            `text="${escapeXml(feed.title || feed.url)}"`,
            `title="${escapeXml(feed.title || feed.url)}"`,
            `type="rss"`,
            `xmlUrl="${escapeXml(feed.url)}"`,
        ]
        if (feed.htmlUrl) {
            attrs.push(`htmlUrl="${escapeXml(feed.htmlUrl)}"`)
        }
        lines.push(`${indent}<outline ${attrs.join(' ')} />`)
    }
    for (const group of groups) {
        if (!group.feeds.length) {
            continue
        }
        if (group.name) {
            lines.push(`    <outline text="${escapeXml(group.name)}" title="${escapeXml(group.name)}">`)
            group.feeds.forEach((feed) => renderFeed(feed, '      '))
            lines.push('    </outline>')
        } else {
            group.feeds.forEach((feed) => renderFeed(feed, '    '))
        }
    }
    lines.push('  </body>', '</opml>')
    return lines.join('\n')
}
