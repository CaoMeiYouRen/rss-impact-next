import { describe, it, expect } from 'vitest'
import { filterArticles, isValidRegex } from './filter'
import type { FilterableArticle } from './types'

const NOW = new Date('2026-08-15T12:00:00.000Z')

function article(overrides: Partial<FilterableArticle> & { guid: string }): FilterableArticle {
    return {
        link: `https://example.com/${overrides.guid}`,
        title: `Article ${overrides.guid}`,
        content: `content ${overrides.guid}`,
        summary: `summary ${overrides.guid}`,
        author: 'Example Author',
        categories: ['uncategorized'],
        pubDate: new Date('2026-08-15T11:59:00.000Z'),
        ...overrides,
    }
}

describe('isValidRegex', () => {
    it('空正则视为未配置，合法与非法正则区分正确', () => {
        expect(isValidRegex('')).toBe(true)
        expect(isValidRegex('^Article [0-9]+$')).toBe(true)
        expect(isValidRegex('(')).toBe(false)
    })
})

describe('filterArticles', () => {
    const articles: FilterableArticle[] = [
        article({
            guid: '1',
            title: '技术周刊',
            author: 'Alice',
            categories: ['技术', '前端'],
            enclosureUrl: 'https://example.com/article1.png',
            enclosureType: 'image/png',
            enclosureLength: 1024,
            pubDate: new Date('2026-08-15T11:59:30.000Z'),
        }),
        article({
            guid: '2',
            title: '产品周报',
            author: 'Bob',
            categories: ['产品', '运营'],
            enclosureUrl: 'https://example.com/article2.pdf',
            enclosureType: 'application/pdf',
            enclosureLength: 2048,
            pubDate: new Date('2026-08-15T11:55:00.000Z'),
        }),
        article({
            guid: '3',
            title: '技术周报',
            author: 'Carol',
            categories: ['技术'],
            enclosureUrl: 'https://example.com/article3.zip',
            enclosureType: 'application/zip',
            enclosureLength: 4096,
            pubDate: new Date('2026-08-15T10:00:00.000Z'),
        }),
    ]

    it('空条件返回全部文章', () => {
        const result = filterArticles(articles, { filter: {}, filterout: {} }, NOW)
        expect(result.map((item) => item.guid)).toEqual(['1', '2', '3'])
    })

    it('filter 为交集：所有指定字段都满足才保留', () => {
        const result = filterArticles(articles, {
            filter: {
                title: '技术|产品',
                categories: '技术|产品',
                author: 'Alice|Bob',
                enclosureLength: '2 KiB',
            },
            filterout: {},
        }, NOW)
        expect(result.map((item) => item.guid)).toEqual(['1'])
    })

    it('filterout 为并集：任一字段命中即排除', () => {
        const result = filterArticles(articles, {
            filter: {},
            filterout: {
                title: '产品',
                author: 'Alice',
                categories: '运营',
                enclosureType: 'application/zip',
            },
        }, NOW)
        expect(result.map((item) => item.guid)).toEqual([])
    })

    it('filterout 先于 filter 生效，且支持分类任一命中排除', () => {
        const result = filterArticles(articles, {
            filter: { title: '技术' },
            filterout: { categories: '前端|产品' },
        }, NOW)
        expect(result.map((item) => item.guid)).toEqual(['3'])
    })

    it('filter.time 仅过滤带 pubDate 的文章，缺少 pubDate 不受限', () => {
        const withNoDate = article({ guid: '4', pubDate: null })
        const result = filterArticles(
            [...articles, withNoDate],
            { filter: { time: 299 }, filterout: {} },
            NOW,
        )
        expect(result.map((item) => item.guid)).toEqual(['1', '4'])
        const boundary = filterArticles(
            articles,
            { filter: { time: 300 }, filterout: {} },
            NOW,
        )
        expect(boundary.map((item) => item.guid)).toEqual(['1', '2'])
    })

    it('filter.time 为 0 时禁用时间过滤', () => {
        const result = filterArticles(articles, { filter: { time: 0 }, filterout: {} }, NOW)
        expect(result.map((item) => item.guid)).toEqual(['1', '2', '3'])
    })

    it('enclosureLength 使用严格大于比较，文章体积为空时跳过条件', () => {
        const result = filterArticles(
            [
                article({ guid: 'small', enclosureLength: 1024 }),
                article({ guid: 'equal', enclosureLength: 2048 }),
                article({ guid: 'large', enclosureLength: 4096 }),
                article({ guid: 'unknown', enclosureLength: null }),
            ],
            { filter: { enclosureLength: '2 KiB' }, filterout: {} },
            NOW,
        )
        expect(result.map((item) => item.guid)).toEqual(['small', 'unknown'])
    })

    it('配置 limit 时按上限截断，未配置时默认 20 条', () => {
        const many = Array.from({ length: 25 }, (_, index) => article({ guid: `item-${index}` }))
        expect(filterArticles(many, { filter: {}, filterout: {} }, NOW)).toHaveLength(20)
        expect(filterArticles(many, { filter: { limit: 5 }, filterout: {} }, NOW)).toHaveLength(5)
    })

    it('文章字段缺失时跳过对应过滤条件', () => {
        const noFields = article({ guid: 'empty', title: null, categories: null, author: '' })
        const result = filterArticles(
            [noFields],
            { filter: { title: '不存在', author: '不存在', categories: '不存在' }, filterout: {} },
            NOW,
        )
        expect(result.map((item) => item.guid)).toEqual(['empty'])
    })

    it('非法正则跳过该条件而不是抛出异常', () => {
        const result = filterArticles(
            articles,
            { filter: { title: '[' }, filterout: { author: '(' } },
            NOW,
        )
        expect(result.map((item) => item.guid)).toEqual(['1', '2', '3'])
    })

    it('分类字段支持多个分类任一匹配', () => {
        const result = filterArticles(articles, {
            filter: { categories: '前端|运营' },
            filterout: {},
        }, NOW)
        expect(result.map((item) => item.guid)).toEqual(['1', '2'])
    })

    it('分类条件区分空数组与缺失：filter 空数组不匹配，filterout 空数组不排除', () => {
        const items = [
            article({ guid: 'empty', categories: [] }),
            article({ guid: 'missing', categories: null }),
            article({ guid: 'undef', categories: undefined }),
            article({ guid: 'match', categories: ['技术'] }),
            article({ guid: 'other', categories: ['产品'] }),
        ]
        const filterResult = filterArticles(items, {
            filter: { categories: '技术' },
            filterout: {},
        }, NOW)
        expect(filterResult.map((item) => item.guid)).toEqual(['missing', 'undef', 'match'])

        const filterOutResult = filterArticles(items, {
            filter: {},
            filterout: { categories: '技术' },
        }, NOW)
        expect(filterOutResult.map((item) => item.guid)).toEqual(['empty', 'missing', 'undef', 'other'])
    })

    it('limit 为 0 时回退默认 20 条', () => {
        const many = Array.from({ length: 25 }, (_, index) => article({ guid: `fallback-${index}` }))
        expect(filterArticles(many, { filter: { limit: 0 }, filterout: {} }, NOW)).toHaveLength(20)
    })
})
