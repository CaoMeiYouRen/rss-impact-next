/**
 * 自动抓取全文（对齐旧版 isFetchFullText / getFullText 能力）
 *
 * 无需配置 CSS 查询器：拉取文章页 HTML → jsdom 提取正文（article/main 优先）→
 * 剔除导航/侧栏/页脚等噪音节点 → DOMPurify 过滤 XSS → 返回结构化结果。
 */

import { JSDOM } from 'jsdom'
import { fetchUrl, type FetchUrlOptions } from './fetcher'
import { sanitizeHtml } from './sanitize'
import type { FullTextResult } from './types'

/** 正文噪音节点（采集时移除） */
const NOISE_SELECTORS = [
    'script',
    'style',
    'noscript',
    'iframe',
    'svg',
    'form',
    'nav',
    'aside',
    'footer',
    'header',
    '.advertisement',
    '.ads',
    '.ad',
    '.related',
    '.comments',
    '.share',
    '.breadcrumb',
].join(',')

/** 正文容器选择器优先级：article → main → [role=main] → body */
const CONTENT_SELECTORS = ['article', 'main', '[role="main"]', 'body']

/**
 * 从 HTML 中提取正文
 *
 * @param html 文章页 HTML
 * @param url 文章页 URL（用于解析相对链接与 meta 标签）
 */
export function extractFullText(html: string, url: string): FullTextResult {
    const { window } = new JSDOM(html, { url })
    const { document } = window

    const container = CONTENT_SELECTORS
        .map((selector) => document.querySelector(selector))
        .find((element) => element !== null)
    if (!container) {
        return {}
    }

    // 剔除噪音节点
    container.querySelectorAll(NOISE_SELECTORS).forEach((node) => node.remove())

    // 标题限定在正文容器内，避免取到站点级标题
    const title = container.querySelector('h1')?.textContent?.trim() ?? null
    const author = document.querySelector('meta[name="author"]')?.getAttribute('content')
        ?? document.querySelector('[rel="author"]')?.textContent?.trim()
        ?? null
    const datePublished = document.querySelector('time[datetime]')?.getAttribute('datetime')
        ?? document.querySelector('meta[property="article:published_time"]')?.getAttribute('content')
        ?? null
    const excerpt = document.querySelector('meta[name="description"]')?.getAttribute('content')?.trim() ?? null

    // 正文：取容器内部 HTML，过滤 XSS
    const content = sanitizeHtml(container.innerHTML) ?? null

    return {
        title,
        content,
        author,
        datePublished,
        excerpt,
    }
}

/**
 * 抓取文章页全文（拉取 HTML + 提取正文 + XSS 过滤）
 *
 * @throws 拉取失败（非 2xx / 超时 / 空响应）时抛出错误
 */
/** 全文 HTML 拉取字节上限（默认 2 MiB） */
export const FULLTEXT_MAX_BYTES = 2 * 1024 * 1024

export async function getFullText(url: string, options: FetchUrlOptions = {}): Promise<FullTextResult> {
    const html = await fetchUrl(url, {
        ...options,
        timeoutMs: options.timeoutMs ?? 2 * 60 * 1000,
        maxBytes: options.maxBytes ?? FULLTEXT_MAX_BYTES,
    })
    return extractFullText(html, url)
}
