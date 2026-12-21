/**
 * Hook / 自定义查询共用的 filter / filterout 过滤语义
 *
 * - filter：全部指定字段均满足（交集），最后按 limit 截断
 * - filterout：任一指定字段命中即排除（并集）
 * - 正则使用 XRegExp `ig`，非法正则跳过该条件（保存时已由 schema 拦截）
 */

import dayjs from 'dayjs'
import XRegExp from 'xregexp'
import { DEFAULT_FILTER_LIMIT, FILTER_FIELDS, FILTER_OUT_FIELDS } from './constants'
import type { FilterableArticle, HookFilter, HookFilterOut } from './types'
import { parseDataSize } from '@/lib/utils/bytes'

export interface FilterCondition {
    filter?: HookFilter | null
    filterout?: HookFilterOut | null
}

/** 校验正则表达式能否被 XRegExp 编译（空字符串视为未配置） */
export function isValidRegex(pattern: string): boolean {
    if (!pattern) {
        return true
    }
    try {
        XRegExp(pattern, 'ig')
        return true
    } catch {
        return false
    }
}

function matchesPattern(pattern: string, value: string | number): boolean {
    if (value === '') {
        return false
    }
    if (!isValidRegex(pattern)) {
        return false
    }
    return XRegExp(pattern, 'ig').test(String(value))
}

function getFieldValue(article: FilterableArticle, field: string): string | null | undefined {
    switch (field) {
        case 'link':
            return article.link
        case 'title':
            return article.title
        case 'content':
            return article.content
        case 'summary':
            return article.summary
        case 'author':
            return article.author
        case 'enclosureUrl':
            return article.enclosureUrl
        case 'enclosureType':
            return article.enclosureType
        default:
            return undefined
    }
}

function passesFilterOut(article: FilterableArticle, filterout: HookFilterOut): boolean {
    return FILTER_OUT_FIELDS.every((field) => {
        const pattern = filterout[field]
        if (!pattern) {
            return true
        }
        if (field === 'categories') {
            if (article.categories === null || article.categories === undefined) {
                return true
            }
            if (!isValidRegex(pattern)) {
                return true
            }
            return !article.categories.some((category) => matchesPattern(pattern, category))
        }
        const value = getFieldValue(article, field)
        if (value === null || value === undefined || value === '') {
            return true
        }
        if (!isValidRegex(pattern)) {
            return true
        }
        return !matchesPattern(pattern, value)
    })
}

function passesFilter(article: FilterableArticle, filter: HookFilter): boolean {
    return FILTER_FIELDS.every((field) => {
        const rawPattern = filter[field]
        if (!rawPattern) {
            return true
        }
        if (field === 'enclosureLength') {
            if (!article.enclosureLength) {
                return true
            }
            if (typeof rawPattern !== 'string' && typeof rawPattern !== 'number') {
                return true
            }
            const threshold = parseDataSize(rawPattern)
            if (!Number.isFinite(threshold)) {
                return true
            }
            return threshold > article.enclosureLength
        }
        if (typeof rawPattern !== 'string') {
            return true
        }
        if (field === 'categories') {
            if (article.categories === null || article.categories === undefined) {
                return true
            }
            if (!isValidRegex(rawPattern)) {
                return true
            }
            return article.categories.some((category) => matchesPattern(rawPattern, category))
        }
        const value = getFieldValue(article, field)
        if (value === null || value === undefined || value === '') {
            return true
        }
        if (!isValidRegex(rawPattern)) {
            return true
        }
        return matchesPattern(rawPattern, value)
    })
}

/**
 * 按条件过滤文章（与旧版 filterArticles 语义对齐）
 *
 * @param articles 原始文章列表
 * @param condition filter / filterout 条件
 * @param now 基准时间（默认当前时间，测试可注入以保持确定性）
 */
export function filterArticles<T extends FilterableArticle>(
    articles: T[],
    condition: FilterCondition,
    now: Date | number | string = new Date(),
): T[] {
    const filter = condition.filter ?? {}
    const filterout = condition.filterout ?? {}
    const current = dayjs(now)
    const limit = filter.limit !== undefined && filter.limit > 0 ? filter.limit : DEFAULT_FILTER_LIMIT

    return articles
        .filter((article) => {
            if (!article.pubDate || !filter.time) {
                return true
            }
            return current.diff(dayjs(article.pubDate), 'second') <= filter.time
        })
        .filter((article) => passesFilterOut(article, filterout))
        .filter((article) => passesFilter(article, filter))
        .slice(0, limit)
}
