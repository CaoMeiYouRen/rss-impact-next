/**
 * Hook 通知/消息文本格式化（对齐旧版 articleItemFormat / articlesFormat / mdToCqcode）
 *
 * 纯逻辑实现，不依赖数据库与网络；HTML → Markdown 采用轻量转换，
 * 覆盖常见标题/段落/链接/图片/列表/加粗/斜体/代码/引用/分割线。
 */
import dayjs from 'dayjs'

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

function decodeCodePoint(code: number, fallback: string): string {
    if (!Number.isInteger(code) || code < 0 || code > 0x10FFFF || (code >= 0xD800 && code <= 0xDFFF)) {
        return fallback
    }
    return String.fromCodePoint(code)
}

function decodeHtmlEntities(value: string): string {
    return value
        .replace(/&nbsp;/gi, ' ')
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/&quot;/gi, '"')
        .replace(/&#39;/gi, '\'')
        .replace(/&amp;/gi, '&')
        .replace(/&#(\d+);/g, (match, code: string) => decodeCodePoint(Number(code), match))
        .replace(/&#x([0-9a-f]+);/gi, (match, code: string) => decodeCodePoint(Number.parseInt(code, 16), match))
}

/** 轻量 HTML → Markdown 转换（无额外依赖） */
export function htmlToMarkdown(html: string | null | undefined): string {
    if (!html) {
        return ''
    }
    let text = html
        .replace(/<script[\s\S]*?<\/script>/gi, '')
        .replace(/<style[\s\S]*?<\/style>/gi, '')
        .replace(/<noscript[\s\S]*?<\/noscript>/gi, '')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<hr\s*\/?>/gi, '\n\n---\n\n')
        .replace(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/gi, (_match, level: string, content: string) => `\n\n${'#'.repeat(Number(level))} ${content.replace(/<[^>]+>/g, '').trim()}\n\n`)
        .replace(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/gi, (_match, content: string) => {
            const inner = content
                .replace(/<[^>]+>/g, '')
                .trim()
                .split('\n')
                .map((line) => `> ${line.trim()}`)
                .join('\n')
            return `\n\n${inner}\n\n`
        })
        .replace(/<pre[^>]*>([\s\S]*?)<\/pre>/gi, (_match, content: string) => {
            const code = content.replace(/<[^>]+>/g, '')
            return `\n\n\`\`\`\n${code.trim()}\n\`\`\`\n\n`
        })
        .replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, (_match, content: string) => `\`${content.replace(/<[^>]+>/g, '')}\``)
        .replace(/<img[^>]*src=["']([^"']+)["'][^>]*alt=["']([^"']*)["'][^>]*\/?>/gi, (_match, src: string, alt: string) => `![${alt}](${src})`)
        .replace(/<img[^>]*alt=["']([^"']*)["'][^>]*src=["']([^"']+)["'][^>]*\/?>/gi, (_match, alt: string, src: string) => `![${alt}](${src})`)
        .replace(/<img[^>]*src=["']([^"']+)["'][^>]*\/?>/gi, (_match, src: string) => `![](${src})`)
        .replace(/<a[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_match, href: string, label: string) => {
            const textLabel = label.replace(/<[^>]+>/g, '').trim()
            return `[${textLabel || href}](${href})`
        })
        .replace(/<(?:strong|b)[^>]*>([\s\S]*?)<\/(?:strong|b)>/gi, (_match, content: string) => `**${content.replace(/<[^>]+>/g, '')}**`)
        .replace(/<(?:em|i)[^>]*>([\s\S]*?)<\/(?:em|i)>/gi, (_match, content: string) => `*${content.replace(/<[^>]+>/g, '')}*`)
        .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_match, content: string) => `\n- ${content.replace(/<[^>]+>/g, '').trim()}\n`)
        .replace(/<\/(?:p|div|section|article|ul|ol|table|tr)>/gi, '\n\n')
        .replace(/<[^>]+>/g, '')
    text = decodeHtmlEntities(text)
    return text
        .replace(/[ \t]+\n/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim()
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
