/**
 * regular Hook 执行器：对过滤后的文章正文与摘要执行 XRegExp 替换
 *
 * 单篇异常只记日志并保留原文；配置非法/空正则运行时跳过并记录警告，不拖垮队列。
 */
import XRegExp from 'xregexp'
import type { Repository } from 'typeorm'
import type { Article } from '@/server/entities/article.entity'
import type { RegularHookConfig } from '@/lib/hooks/types'
import { logger } from '@/server/utils/logger'
import { sanitizeLogText } from '@/server/utils/log-sanitize'

export interface RegularExecutorOptions {
    config: RegularHookConfig
    articles: Article[]
    articleRepository: Repository<Article>
}

export interface RegularExecutorResult {
    updated: number
    skipped: number
}

export async function executeRegularHook(options: RegularExecutorOptions): Promise<RegularExecutorResult> {
    const { config, articles, articleRepository } = options
    const pattern = config?.contentRegular
    const replacement = config?.contentReplace ?? ''
    if (!pattern) {
        logger.warn('regular Hook 正则为空，已跳过执行')
        return { updated: 0, skipped: articles.length }
    }
    let regex: RegExp
    try {
        regex = XRegExp(pattern, 'ig')
    } catch (error) {
        logger.warn(`regular Hook 正则无效，已跳过执行: ${sanitizeLogText(error, 200)}`)
        return { updated: 0, skipped: articles.length }
    }
    let updated = 0
    let skipped = 0
    for (const article of articles) {
        try {
            regex.lastIndex = 0
            const content = typeof article.content === 'string'
                ? article.content.replace(regex, replacement)
                : article.content
            regex.lastIndex = 0
            const snippet = typeof article.contentSnippet === 'string'
                ? article.contentSnippet.replace(regex, replacement)
                : article.contentSnippet
            const contentChanged = content !== article.content
            const snippetChanged = snippet !== article.contentSnippet
            if (!contentChanged && !snippetChanged) {
                continue
            }
            const originalContent = article.content
            const originalSnippet = article.contentSnippet
            article.content = content
            article.contentSnippet = snippet
            try {
                await articleRepository.save(article)
                updated++
            } catch (saveError) {
                article.content = originalContent
                article.contentSnippet = originalSnippet
                skipped++
                logger.warn(`regular Hook 保存文章失败（${sanitizeLogText(article.id, 120)}）: ${sanitizeLogText(saveError, 200)}`)
            }
        } catch (error) {
            skipped++
            logger.warn(`regular Hook 处理文章失败（${sanitizeLogText(article.id, 120)}）: ${sanitizeLogText(error, 200)}`)
        }
    }
    return { updated, skipped }
}
