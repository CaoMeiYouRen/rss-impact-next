/**
 * aiSummary Hook 执行器（OpenAI 兼容 /v1/chat/completions，自建 HTTP 客户端）
 *
 * - 按 action 生成摘要或分类标签；支持自定义 endpoint/model/prompt/responseFormat/token 切分
 * - 请求经共享出站层（SSRF/代理/超时），API Key 仅放 Authorization 头且不写日志
 * - 单篇/单段失败只记脱敏日志，不写坏数据；无有效响应时不覆盖已有 aiSummary/categories
 */
import type { Repository } from 'typeorm'
import type { Article } from '@/server/entities/article.entity'
import type { AISummaryHookConfig } from '@/lib/hooks/types'
import { getArticleContent } from '@/lib/hooks/article-format'
import { getAiSystemPrompt } from '@/lib/hooks/ai-prompts'
import { estimateTokens, limitToken, splitStringByToken } from '@/lib/hooks/token'
import { outboundRequest } from '@/lib/outbound/request'
import { logger } from '@/server/utils/logger'
import { sanitizeLogText } from '@/server/utils/log-sanitize'

export interface AiSummaryExecutorOptions {
    config: AISummaryHookConfig
    articles: Article[]
    proxyUrl?: string | null
    articleRepository: Repository<Article>
    /** 可选调度器（用于注入 AI 子队列并发控制） */
    schedule?: (task: () => Promise<void>, article: Article) => Promise<void>
}

export interface AiSummaryExecutorResult {
    processed: number
    updated: number
    failed: number
}

function resolveEndpoint(endpoint: string | undefined): string {
    const base = (endpoint ?? 'https://api.openai.com/v1').replace(/\/+$/u, '')
    return base.endsWith('/chat/completions') ? base : `${base}/chat/completions`
}

function resolveResponseFormat(value: AISummaryHookConfig['responseFormat'], action: string): string {
    if (!value || value === 'json') {
        return action === 'generateCategory' ? 'json_object' : 'text'
    }
    return value
}

function extractContent(responseData: unknown): string {
    if (!responseData || typeof responseData !== 'object') {
        return ''
    }
    const choices = (responseData as { choices?: unknown }).choices
    if (!Array.isArray(choices)) {
        return ''
    }
    const first = choices[0] as { message?: { content?: unknown } } | undefined
    const content = first?.message?.content
    return typeof content === 'string' ? content.trim() : ''
}

async function requestChatCompletion(options: {
    config: AISummaryHookConfig
    systemPrompt: string
    userContent: string
    endpoint: string
    model: string
    action: string
    responseFormat: string
    proxyUrl?: string | null
}): Promise<string> {
    const { config, systemPrompt, userContent, endpoint, model, action, responseFormat, proxyUrl } = options
    const timeoutMs = (config.timeout && config.timeout > 0 ? config.timeout : 120) * 1000
    const response = await outboundRequest({
        url: endpoint,
        method: 'POST',
        headers: {
            'content-type': 'application/json',
            Authorization: `Bearer ${config.apiKey}`,
        },
        data: {
            model,
            messages: [
                { role: 'system', content: systemPrompt },
                { role: 'user', content: userContent },
            ],
            n: 1,
            temperature: config.temperature ?? 0,
            max_tokens: config.maxTokens ?? 2048,
            response_format: { type: responseFormat },
        },
        timeoutMs,
        proxyUrl,
        responseType: 'auto',
    })
    if (action === 'generateCategory' && response.data === undefined) {
        return ''
    }
    return extractContent(response.data)
}

export async function executeAiSummaryHook(options: AiSummaryExecutorOptions): Promise<AiSummaryExecutorResult> {
    const { config, articles, proxyUrl, articleRepository, schedule } = options
    if (config?.type !== 'openAI') {
        logger.warn(`不支持的 AI 大模型类型：${sanitizeLogText(String(config?.type ?? ''), 64)}`)
        return { processed: 0, updated: 0, failed: 0 }
    }
    const action = config.action ?? 'summary'
    const endpoint = resolveEndpoint(config.endpoint)
    const model = config.model ?? 'gpt-3.5-turbo'
    const maxContextLength = config.maxContextLength ?? 4096
    const minContentLength = config.minContentLength ?? 1024
    const contentType = config.contentType ?? 'text'
    const isSnippet = contentType === 'text'
    const isIncludeTitle = config.isIncludeTitle ?? true
    const isSplit = config.isSplit ?? true
    const responseFormat = resolveResponseFormat(config.responseFormat, action)
    const systemPrompt = getAiSystemPrompt(action, config.prompt)
    const reservedTokens = maxContextLength - estimateTokens(systemPrompt)
    if (reservedTokens <= 0) {
        logger.warn('AI Hook 最大 token 数过小，已跳过执行')
        return { processed: 0, updated: 0, failed: articles.length }
    }

    const candidateArticles = articles.filter((article) => {
        if (action === 'summary' && config.isOnlySummaryEmpty && article.summary) {
            return false
        }
        if (minContentLength === 0) {
            return true
        }
        let content = getArticleContent(article, isSnippet, isIncludeTitle)
        if (action === 'generateCategory' && article.categories?.length) {
            content += `\ncategories: ${article.categories.join(', ')}`
        }
        return content.length >= minContentLength
    })
    if (!candidateArticles.length) {
        return { processed: 0, updated: 0, failed: 0 }
    }

    let processed = 0
    let updated = 0
    let failed = 0

    const processArticle = async (article: Article): Promise<void> => {
        processed++
        try {
            let content = getArticleContent(article, isSnippet, isIncludeTitle)
            if (action === 'generateCategory' && article.categories?.length) {
                content += `\ncategories: ${article.categories.join(', ')}`
            }
            const chunks = isSplit
                ? splitStringByToken(content, reservedTokens)
                : [limitToken(content, reservedTokens)]
            if (!chunks.length || chunks.every((chunk) => !chunk)) {
                failed++
                return
            }
            if (action === 'summary') {
                const summaries: string[] = []
                let allSucceeded = true
                for (const chunk of chunks) {
                    try {
                        const result = await requestChatCompletion({
                            config,
                            systemPrompt,
                            userContent: chunk,
                            endpoint,
                            model,
                            action,
                            responseFormat,
                            proxyUrl,
                        })
                        if (!result) {
                            allSucceeded = false
                            continue
                        }
                        summaries.push(result)
                    } catch (error) {
                        allSucceeded = false
                        logger.error(`AI 总结请求失败（文章 ${sanitizeLogText(article.id, 120)}）: ${sanitizeLogText(error, 300)}`)
                    }
                }
                if (allSucceeded && summaries.length === chunks.length) {
                    const aiSummary = summaries.join('').trim()
                    if (aiSummary) {
                        article.aiSummary = aiSummary
                        await articleRepository.save(article)
                        updated++
                    } else {
                        failed++
                    }
                } else {
                    failed++
                }
                return
            }
            if (action === 'generateCategory') {
                const categories: string[] = []
                let allChunksSucceeded = true
                for (const chunk of chunks) {
                    try {
                        const result = await requestChatCompletion({
                            config,
                            systemPrompt,
                            userContent: chunk,
                            endpoint,
                            model,
                            action,
                            responseFormat,
                            proxyUrl,
                        })
                        if (!result) {
                            allChunksSucceeded = false
                            continue
                        }
                        const parsed = JSON.parse(result) as { error?: unknown, tags?: unknown }
                        if (parsed?.error) {
                            allChunksSucceeded = false
                            logger.error(`AI 分类返回错误（文章 ${sanitizeLogText(article.id, 120)}）: ${sanitizeLogText(parsed.error, 200)}`)
                            continue
                        }
                        if (!Array.isArray(parsed?.tags)) {
                            allChunksSucceeded = false
                            continue
                        }
                        for (const tag of parsed.tags) {
                            if (typeof tag === 'string' && tag.trim()) {
                                categories.push(tag.trim())
                            }
                        }
                    } catch (error) {
                        allChunksSucceeded = false
                        logger.error(`AI 分类请求/解析失败（文章 ${sanitizeLogText(article.id, 120)}）: ${sanitizeLogText(error, 300)}`)
                    }
                }
                if (allChunksSucceeded && categories.length > 0) {
                    const merged = Array.from(new Set([...(article.categories ?? []), ...categories]))
                    article.categories = merged
                    await articleRepository.save(article)
                    updated++
                } else {
                    failed++
                }
            }
        } catch (error) {
            failed++
            logger.error(`AI Hook 处理文章失败（${sanitizeLogText(article.id, 120)}）: ${sanitizeLogText(error, 300)}`)
        }
    }

    await Promise.all(candidateArticles.map((article) => {
        if (schedule) {
            return schedule(() => processArticle(article), article)
        }
        return processArticle(article)
    }))
    return { processed, updated, failed }
}
