/**
 * 自动抓取全文（对齐旧版 isFetchFullText / getFullText 能力）
 *
 * 纯函数 `extract(html, url)`：拉取与提取分离，默认采用 Readability 风格启发式评分选择正文容器，
 * 剔除导航/侧栏/页脚等噪音节点，DOMPurify 过滤 XSS；不联网、不读全局状态。
 */

import { JSDOM } from 'jsdom'
import { fetchUrl, type FetchUrlOptions } from './fetcher'
import { sanitizeHtml } from './sanitize'
import type { FullTextResult } from './types'

/** 单次提取允许的最大 HTML 长度（与全文拉取默认上限一致，防止超大输入占用 CPU） */
export const MAX_EXTRACT_HTML_LENGTH = 2 * 1024 * 1024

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
    '[role="navigation"]',
    '[role="complementary"]',
    '[role="contentinfo"]',
    '.advertisement',
    '.ads',
    '.ad',
    '.related',
    '.related-posts',
    '.comments',
    '#comments',
    '.share',
    '.breadcrumb',
    '.sidebar',
    '#sidebar',
    '.side-bar',
    '.widget',
    '.recommend',
    '.newsletter',
    '.modal',
    '.popup',
].join(',')

/** 语义内容容器选择器 */
const CONTENT_SELECTOR = 'article, main, [role="main"]'

/** 候选正文容器（无 article/main 时参与评分） */
const CANDIDATE_SELECTOR = 'article, main, [role="main"], section, div, body'

const POSITIVE_SIGNATURE = /(?:^|[-_ ])(?:article|content|entry|main|post|body|text|story)(?:$|[-_ ])|正文|文章|内容/iu
const NEGATIVE_SIGNATURE = /(?:^|[-_ ])(?:comment|footer|sidebar|nav|menu|share|related|ad|advert|breadcrumb|recommend|hot|login|popup|modal|widget)(?:$|[-_ ])/iu

function normalizeText(value: string | null | undefined): string {
    return (value ?? '').replace(/\s+/gu, ' ').trim()
}

function nonEmpty(value: string | null | undefined): string | null {
    const trimmed = value?.trim()
    if (!trimmed) {
        return null
    }
    return trimmed
}

function signatureWeight(element: Element): number {
    const signature = `${element.getAttribute('class') ?? ''} ${element.getAttribute('id') ?? ''}`
    let weight = 0
    if (POSITIVE_SIGNATURE.test(signature)) {
        weight += 25
    }
    if (NEGATIVE_SIGNATURE.test(signature)) {
        weight -= 25
    }
    return weight
}

function isNegativeCandidate(element: Element): boolean {
    const signature = `${element.getAttribute('class') ?? ''} ${element.getAttribute('id') ?? ''}`
    return NEGATIVE_SIGNATURE.test(signature)
}

function scoreCandidate(element: Element): number {
    const text = normalizeText(element.textContent)
    const textLength = text.length
    if (textLength === 0) {
        return Number.NEGATIVE_INFINITY
    }
    const paragraphCount = element.querySelectorAll('p, pre, blockquote').length
    const linkTextLength = Array.from(element.querySelectorAll('a'))
        .reduce((total, anchor) => total + normalizeText(anchor.textContent).length, 0)
    const linkDensity = linkTextLength / textLength
    const punctuationCount = Math.min(30, (text.match(/[,，。.!?！？;；:：]/gu) ?? []).length)
    let score = Math.min(40, textLength / 10) + Math.min(20, paragraphCount * 4) + punctuationCount + signatureWeight(element)
    if (element.matches(CONTENT_SELECTOR)) {
        score += 30
    }
    if (linkDensity > 0.5) {
        score -= 40
    } else if (linkDensity > 0.25) {
        score -= 15
    }
    return score
}

function pickBestContainer(elements: Element[]): Element | null {
    let best: Element | null = null
    let bestScore = Number.NEGATIVE_INFINITY
    for (const element of elements) {
        if (isNegativeCandidate(element)) {
            continue
        }
        const score = scoreCandidate(element)
        if (score > bestScore) {
            best = element
            bestScore = score
        }
    }
    return bestScore > 0 ? best : null
}

function removeNoiseBySignature(document: Document): void {
    const containers = document.querySelectorAll('article, section, div, aside, ul, ol')
    for (const element of Array.from(containers)) {
        if (element.closest('pre, code') || !isNegativeCandidate(element)) {
            continue
        }
        // 布局包裹容器（如 content-with-sidebar）可能包含正文语义容器，不整体删除
        if (element.querySelector('article, main, [role="main"]')) {
            continue
        }
        element.remove()
    }
}

function selectContentContainer(document: Document): Element | null {
    const articles = Array.from(document.querySelectorAll('article'))
        .filter((element) => !isNegativeCandidate(element) && normalizeText(element.textContent).length > 0)
    const bestArticle = pickBestContainer(articles)
    if (bestArticle) {
        const articleText = normalizeText(bestArticle.textContent)
        const paragraphCount = bestArticle.querySelectorAll('p, pre, blockquote').length
        if (articleText.length >= 300 || paragraphCount >= 2) {
            return bestArticle
        }
    }
    const semantic = Array.from(document.querySelectorAll(CONTENT_SELECTOR))
        .filter((element) => !isNegativeCandidate(element) && normalizeText(element.textContent).length > 0)
    const bestSemantic = pickBestContainer(semantic)
    if (bestArticle && bestSemantic) {
        return scoreCandidate(bestArticle) >= scoreCandidate(bestSemantic) ? bestArticle : bestSemantic
    }
    if (bestArticle) {
        return bestArticle
    }
    if (bestSemantic) {
        return bestSemantic
    }
    const candidates = Array.from(document.querySelectorAll(CANDIDATE_SELECTOR))
        .filter((element) => !isNegativeCandidate(element))
    return pickBestContainer(candidates)
}

function metaContent(document: Document, selectors: string[]): string | null {
    for (const selector of selectors) {
        const value = document.querySelector(selector)?.getAttribute('content')?.trim()
        if (value) {
            return value
        }
    }
    return null
}

function resolveRelativeUrls(container: Element, url: string): void {
    const attributes: [string, string][] = [
        ['a[href]', 'href'],
        ['img[src]', 'src'],
        ['source[src]', 'src'],
        ['video[poster]', 'poster'],
    ]
    for (const [selector, attribute] of attributes) {
        for (const element of Array.from(container.querySelectorAll(selector))) {
            const raw = element.getAttribute(attribute)?.trim()
            if (!raw || /^(?:[a-z][a-z\d+.-]*:|\/\/|#)/iu.test(raw)) {
                continue
            }
            try {
                element.setAttribute(attribute, new URL(raw, url).toString())
            } catch {
                // 无法解析的相对地址保持原样
            }
        }
    }
}

/**
 * 从 HTML 中提取正文（纯函数，不发起网络请求）
 *
 * 流程：解析 DOM → 移除噪音节点 → 优先使用 article/main 语义容器（无则按 Readability 风格评分选择）
 * → 提取元数据与正文 HTML → 解析相对链接 → XSS 过滤。
 *
 * @param html 文章页 HTML
 * @param url 文章页 URL（用于解析相对链接与 meta 标签）
 */
export function extract(html: string, url: string): FullTextResult {
    if (!html || html.length > MAX_EXTRACT_HTML_LENGTH) {
        return {}
    }

    const { document } = new JSDOM(html, { url }).window

    document.querySelectorAll(NOISE_SELECTORS).forEach((node) => node.remove())
    removeNoiseBySignature(document)

    const container = selectContentContainer(document)
    if (!container) {
        return {}
    }

    container.querySelectorAll(NOISE_SELECTORS).forEach((node) => node.remove())
    resolveRelativeUrls(container, url)

    const content = sanitizeHtml(container.innerHTML) || null
    if (!content) {
        return {}
    }

    const containerHeading = nonEmpty(container.querySelector('h1')?.textContent)
    const title = metaContent(document, ['meta[property="og:title"]', 'meta[name="twitter:title"]'])
        ?? containerHeading
        ?? nonEmpty(document.title)
    const author = metaContent(document, ['meta[name="author"]', 'meta[property="article:author"]'])
        ?? document.querySelector('[rel="author"]')?.textContent?.trim()
        ?? null
    const datePublished = metaContent(document, ['meta[property="article:published_time"]', 'meta[name="pubdate"]'])
        ?? document.querySelector('time[datetime]')?.getAttribute('datetime')
        ?? null
    const excerpt = metaContent(document, ['meta[name="description"]', 'meta[property="og:description"]'])
        ?? null

    return {
        title: nonEmpty(title),
        content,
        author,
        datePublished,
        excerpt,
    }
}

/**
 * 兼容旧调用名：从 HTML 中提取正文
 */
export const extractFullText = extract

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
    return extract(html, url)
}
