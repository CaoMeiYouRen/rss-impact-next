/**
 * 自定义查询输出数据项转换（空 pubDate 安全处理）
 */
export interface CustomQueryDataItem {
    id: string
    guid: string
    link?: string | null
    title: string
    content: {
        html: string
        text: string
    }
    description: string
    summary: string
    category?: string[] | null
    pubDate?: string
    updated?: string
    author?: string | null
    enclosure_url?: string | null
    enclosure_type?: string | null
    enclosure_length?: number | null
}

export interface CustomQueryData {
    title: string
    link: string
    feedLink: string
    description: string
    subtitle: string
    author: string
    ttl: number
    lastBuildDate: string
    item: CustomQueryDataItem[]
}

export interface ArticleDataItemInput {
    guid: string
    link?: string | null
    title?: string | null
    content?: string | null
    contentSnippet?: string | null
    summary?: string | null
    aiSummary?: string | null
    pubDate?: Date | string | null
    author?: string | null
    categories?: string[] | null
    enclosureUrl?: string | null
    enclosureType?: string | null
    enclosureLength?: number | null
}

function safeUtcDate(value: Date | string | null | undefined): string | undefined {
    if (!value) {
        return undefined
    }
    const date = value instanceof Date ? value : new Date(value)
    if (Number.isNaN(date.getTime())) {
        return undefined
    }
    return date.toUTCString()
}

/** Article → DataItem（空 pubDate 不抛错，省略日期字段） */
export function articleToDataItem(
    article: ArticleDataItemInput,
    option: { useAiSummary?: boolean, appendAiSummary?: boolean } = {},
): CustomQueryDataItem {
    const { useAiSummary = false, appendAiSummary = false } = option
    let content = article.content ?? ''
    let contentSnippet = article.contentSnippet ?? ''
    if (appendAiSummary && article.aiSummary) {
        content = `<p><b>AI 输出：\n${article.aiSummary}</b></p>\n<hr/>\n\n${content}`
        contentSnippet = `AI 输出：\n${article.aiSummary}\n\n${contentSnippet}`
    }
    const date = safeUtcDate(article.pubDate)
    return {
        id: article.guid,
        guid: article.guid,
        link: article.link ?? null,
        title: article.title ?? '',
        content: {
            html: content.replace(/\n/g, '<br>'),
            text: contentSnippet,
        },
        description: content.replace(/\n/g, '<br>'),
        summary: [useAiSummary ? article.aiSummary : null, article.summary, article.contentSnippet?.slice(0, 256)]
            .find((value): value is string => typeof value === 'string' && value.length > 0) ?? '',
        category: article.categories ?? undefined,
        ...(date ? { pubDate: date, updated: date } : {}),
        author: article.author ?? null,
        enclosure_url: article.enclosureUrl ?? null,
        enclosure_type: article.enclosureType ?? null,
        enclosure_length: article.enclosureLength ?? null,
    }
}
