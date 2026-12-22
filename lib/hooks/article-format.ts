/**
 * Hook 通知/消息文本格式化（对齐旧版 articleItemFormat / articlesFormat / mdToCqcode）
 *
 * 纯逻辑实现，不依赖数据库与网络；HTML → Markdown 采用轻量转换，
 * 覆盖常见标题/段落/链接/图片/列表/加粗/斜体/代码/引用/分割线。
 */
import dayjs from 'dayjs'
import { JSDOM } from 'jsdom'

export interface ArticleFormatOption {
    /** 是否为 Markdown 格式 */
    isMarkdown?: boolean
    /** 是否为纯文本（去除 HTML） */
    isSnippet?: boolean
    /** 只推送总结部分 */
    onlySummary?: boolean
    /** 使用 AI 总结 */
    useAiSummary?: boolean
    /** 增加 AI 总结 */
    appendAiSummary?: boolean
}

export interface FormattableArticle {
    title?: string | null
    content?: string | null
    contentSnippet?: string | null
    summary?: string | null
    aiSummary?: string | null
    author?: string | null
    enclosureUrl?: string | null
    link?: string | null
    pubDate?: Date | string | number | null
}

export interface FormattedArticle {
    title: string
    text: string
    date: Date | string | number
}

const WHITESPACE_PATTERN = /\s+/g

export function collapseWhitespace(value?: string | null): string {
    if (!value) {
        return ''
    }
    return value.replace(WHITESPACE_PATTERN, ' ').trim()
}

let markdownWindow: JSDOM['window'] | null = null

function getMarkdownDocument(): Document {
    markdownWindow ??= new JSDOM('').window
    return markdownWindow.document
}

function serializeChildren(node: Node, inPre = false): string {
    let output = ''
    for (const child of Array.from(node.childNodes)) {
        output += serializeNode(child, inPre)
    }
    return output
}

function serializeList(element: Element, ordered: boolean): string {
    const items = Array.from(element.children).filter((child) => child.tagName.toLowerCase() === 'li')
    const lines = items.map((item, index) => {
        const content = serializeChildren(item).trim().replace(/\n+/g, '\n  ')
        return `${ordered ? `${index + 1}.` : '-'} ${content}`
    })
    return `\n\n${lines.join('\n')}\n\n`
}

function serializeNode(node: Node, inPre = false): string {
    if (node.nodeType === 3) {
        const text = node.textContent ?? ''
        if (inPre) {
            return text
        }
        return text.replace(/\s+/g, ' ')
    }
    if (node.nodeType !== 1) {
        return ''
    }
    const element = node as Element
    const tag = element.tagName.toLowerCase()
    switch (tag) {
        case 'script':
        case 'style':
        case 'noscript':
        case 'template':
            return ''
        case 'br':
            return '\n'
        case 'hr':
            return '\n\n---\n\n'
        case 'h1':
        case 'h2':
        case 'h3':
        case 'h4':
        case 'h5':
        case 'h6': {
            const content = collapseWhitespace(serializeChildren(element))
            return `\n\n${'#'.repeat(Number(tag.slice(1)))} ${content}\n\n`
        }
        case 'strong':
        case 'b': {
            const content = serializeChildren(element).trim()
            return content ? `**${content}**` : ''
        }
        case 'em':
        case 'i': {
            const content = serializeChildren(element).trim()
            return content ? `*${content}*` : ''
        }
        case 'del':
        case 's':
        case 'strike': {
            const content = serializeChildren(element).trim()
            return content ? `~~${content}~~` : ''
        }
        case 'code': {
            const content = element.textContent ?? ''
            const ticks = content.includes('`') ? '``' : '`'
            return `${ticks}${content}${ticks}`
        }
        case 'pre': {
            const content = (element.textContent ?? '').replace(/\n+$/, '')
            return `\n\n\`\`\`\n${content}\n\`\`\`\n\n`
        }
        case 'blockquote': {
            const inner = serializeChildren(element).trim().split('\n').map((line) => `> ${line}`).join('\n')
            return `\n\n${inner}\n\n`
        }
        case 'a': {
            const href = element.getAttribute('href')
            const content = serializeChildren(element).trim()
            if (!href) {
                return content
            }
            return `[${content || href}](${href})`
        }
        case 'img': {
            const src = element.getAttribute('src')
            if (!src) {
                return ''
            }
            const alt = element.getAttribute('alt') ?? ''
            return `![${alt}](${src})`
        }
        case 'ul':
            return serializeList(element, false)
        case 'ol':
            return serializeList(element, true)
        case 'p':
        case 'div':
        case 'section':
        case 'article':
        case 'header':
        case 'footer':
        case 'main':
        case 'aside':
        case 'table':
        case 'tr':
        case 'figure':
        case 'figcaption':
            return `\n\n${serializeChildren(element, inPre)}\n\n`
        case 'li':
            return serializeChildren(element, inPre)
        default:
            return serializeChildren(element, inPre)
    }
}

/** 基于 DOM 的 HTML → Markdown 转换（属性顺序/嵌套/实体由 HTML 解析器处理，跳过脚本样式） */
export function htmlToMarkdown(html: string | null | undefined): string {
    if (!html) {
        return ''
    }
    const document = getMarkdownDocument()
    const template = document.createElement('template')
    template.innerHTML = html
    const markdown = serializeChildren(template.content)
        .replace(/[ \t]+/g, ' ')
        .replace(/ ?\n ?/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim()
    return markdown
}

function formatArticleTime(value: Date | string | number): string {
    const date = dayjs(value)
    if (!date.isValid()) {
        return ''
    }
    return date.format('YYYY-MM-DD HH:mm:ss')
}

/** 单篇文章格式化（对齐旧版 articleItemFormat 行为） */
export function articleItemFormat(item: FormattableArticle, option: ArticleFormatOption = {}): FormattedArticle {
    const {
        isMarkdown = false,
        isSnippet = false,
        onlySummary = false,
        useAiSummary = false,
        appendAiSummary = false,
    } = option
    const title = collapseWhitespace(item.title?.replace(/\.\.\.$/, '').replaceAll('<br>', '\n'))
    let text = ''
    let content = ''
    if (onlySummary) {
        if (useAiSummary && item.aiSummary) {
            content = item.aiSummary
        } else if (item.summary) {
            content = item.summary
        } else {
            content = item.contentSnippet?.slice(0, 512) ?? ''
        }
    } else if (isSnippet) {
        if (appendAiSummary && item.aiSummary) {
            content += `AI 输出：\n${item.aiSummary}\n`
        }
        content += item.contentSnippet ?? ''
    } else {
        if (appendAiSummary && item.aiSummary) {
            content += `<p><b>AI 输出：\n${item.aiSummary}</b></p>\n`
        }
        content += item.content ?? ''
    }

    // 排除正文与标题重复
    if (title && !collapseWhitespace(content.replaceAll('<br>', '\n')).includes(title)) {
        text += `${title}\n`
    }

    if (isMarkdown) {
        text += `${htmlToMarkdown(content)}\n`
    } else {
        text += `${content}\n`
    }
    if (item.author) {
        text += `作者：${item.author}\n`
    }
    if (item.enclosureUrl) {
        if (isMarkdown) {
            text += `资源链接：[${item.enclosureUrl}](${item.enclosureUrl})\n`
        } else {
            text += `资源链接：${item.enclosureUrl}\n`
        }
    }
    if (item.link) {
        if (isMarkdown) {
            text += `链接：[${item.link}](${item.link})\n`
        } else {
            text += `链接：${item.link}\n`
        }
    }
    if (item.pubDate) {
        const date = formatArticleTime(item.pubDate)
        if (date) {
            text += `时间：${date}`
        }
    }

    text = text.replace(/(\n[\s|\t]*\r*\n)/g, '\n').replace(/\n+/g, '\n')
    if (isMarkdown) {
        text = text.replace(/\n/g, '\n\n')
    }
    return {
        title,
        text,
        date: item.pubDate ?? '',
    }
}

/** 多篇文章合并格式化 */
export function articlesFormat(articles: FormattableArticle[], option: ArticleFormatOption = {}): string {
    return articles
        .map((item) => articleItemFormat(item, option))
        .map((item) => item.text)
        .join(option.isMarkdown ? '\n\n---\n\n' : '\n')
}

/** 按换行符优先切分为不超过 maxLength 的片段（对齐旧版 splitStringWithLineBreak） */
export function splitStringWithLineBreak(str: string, maxLength: number): string[] {
    if (maxLength <= 0 || !str?.length) {
        return [str]
    }
    const chunks: string[] = []
    let start = 0
    while (start < str.length) {
        let end = start + maxLength
        if (end < str.length && str[end] !== '\n') {
            const lastLineBreak = str.lastIndexOf('\n', end)
            if (lastLineBreak > start) {
                end = lastLineBreak + 1
            } else {
                const nextLineBreak = str.indexOf('\n', end)
                if (nextLineBreak !== -1) {
                    end = nextLineBreak + 1
                }
            }
        }
        if (end > str.length) {
            end = str.length
        }
        chunks.push(str.slice(start, end))
        start = end
    }
    return chunks
}

/** 反转义 Markdown 转义字符（对齐旧版 unescapeMarkdown） */
export function unescapeMarkdown(text: string): string {
    const unescapeChars: Record<string, string> = {
        '\\`': '`',
        '\\*': '*',
        '\\_': '_',
        '\\#': '#',
        '\\\\': '\\',
        '\\[': '[',
        '\\]': ']',
        '\\(': '(',
        '\\)': ')',
        '\\!': '!',
        '\\{': '{',
        '\\}': '}',
        '\\|': '|',
        '&lt;': '<',
        '&gt;': '>',
        '&amp;': '&',
    }
    return text.replace(/\\[`*_#\\[\]()!{}|<>&]|&lt;|&gt;|&amp;/g, (match) => unescapeChars[match] ?? match)
}

function escapeCqParam(value: string): string {
    return value
        .replaceAll('&', '&amp;')
        .replaceAll('[', '&#91;')
        .replaceAll(']', '&#93;')
        .replaceAll(',', '&#44;')
}

/** Markdown → OneBot CQ 码（对齐旧版 mdToCqcode 关键行为，无需额外依赖） */
export function mdToCqcode(md: string): string {
    let result = md
    result = result.replaceAll('\\[', '&#91;').replaceAll('\\]', '&#93;')
    result = unescapeMarkdown(result)
    const imageRegex = /!\[([^[\]]*?)\]\(([^()]*?)\)/g
    const urlRegex = /\[([^[\]]*?)\]\(([^()]*?)\)/g
    result = result.replace(imageRegex, (_match, _altText: string, imageUrl: string) => `[CQ:image,file=${escapeCqParam(imageUrl)},cache=0]`)
    result = result.replace(urlRegex, (match, u1: string, u2: string) => (u1 === u2 ? u1 : match))
    return result
}

/** 获取文章正文（用于 AI 总结/分类；标题与正文去重，兼容空值） */
export function getArticleContent(
    item: Pick<FormattableArticle, 'title' | 'content' | 'contentSnippet'>,
    isSnippet = true,
    hasTitle = true,
): string {
    const title = item.title?.replace(/\.\.\.$/, '') ?? ''
    const content = isSnippet ? (item.contentSnippet ?? '') : (item.content ?? '')
    let text = ''
    if (hasTitle && title && !content.startsWith(title)) {
        text = `${title}\n`
    }
    text += content
    text = text.replace(/(\n[\s|\t]*\r*\n)/g, '\n')
    return text.trim()
}
