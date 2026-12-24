import { describe, expect, it, vi } from 'vitest'
import type { Repository } from 'typeorm'
import { executeRegularHook } from './regular.executor'
import type { Article } from '@/server/entities/article.entity'

function article(overrides: Partial<Article> = {}): Article {
    return {
        id: 'article-1',
        userId: 'user-1',
        guid: 'guid-1',
        content: '<p>foo 123 foo 456</p>',
        contentSnippet: 'foo 123',
        ...overrides,
    } as Article
}

describe('regular Hook 执行器', () => {
    it('同时替换 content 与 contentSnippet，支持捕获组后向引用', async () => {
        const repo = { save: vi.fn((item: Article) => Promise.resolve(item)) } as unknown as Repository<Article>
        const articles = [article()]
        const result = await executeRegularHook({
            config: { contentRegular: 'foo (\\d+)', contentReplace: 'bar-$1' },
            articles,
            articleRepository: repo,
        })
        expect(result).toEqual({ updated: 1, skipped: 0 })
        expect(articles[0]!.content).toBe('<p>bar-123 bar-456</p>')
        expect(articles[0]!.contentSnippet).toBe('bar-123')
        expect(repo.save).toHaveBeenCalledWith(articles[0])
    })

    it('批量处理按单篇保存隔离：单篇保存失败不影响其他文章且回退内存修改', async () => {
        const saved: Article[] = []
        const repo = {
            save: vi.fn((item: Article) => {
                if (item.id === 'article-fail') {
                    return Promise.reject(new Error('db save failed'))
                }
                saved.push(item)
                return Promise.resolve(item)
            }),
        } as unknown as Repository<Article>
        const ok = article({ id: 'article-ok' })
        const bad = article({ id: 'article-fail', content: '<p>foo bad</p>', contentSnippet: 'foo bad' })
        const result = await executeRegularHook({
            config: { contentRegular: 'foo', contentReplace: 'bar' },
            articles: [ok, bad],
            articleRepository: repo,
        })
        expect(result).toEqual({ updated: 1, skipped: 1 })
        expect(repo.save).toHaveBeenCalledTimes(2)
        expect(saved.map((item) => item.id)).toEqual(['article-ok'])
        expect(ok.content).toBe('<p>bar 123 bar 456</p>')
        expect(bad.content).toBe('<p>foo bad</p>')
        expect(bad.contentSnippet).toBe('foo bad')
    })

    it('无匹配时不保存并返回 updated=0', async () => {
        const repo = { save: vi.fn() } as unknown as Repository<Article>
        const result = await executeRegularHook({
            config: { contentRegular: 'not-exist', contentReplace: 'x' },
            articles: [article()],
            articleRepository: repo,
        })
        expect(result.updated).toBe(0)
        expect(repo.save).not.toHaveBeenCalled()
    })

    it('空正则或非法正则运行时跳过并记录警告，不抛错', async () => {
        const repo = { save: vi.fn() } as unknown as Repository<Article>
        const articles = [article()]
        expect(await executeRegularHook({
            config: { contentRegular: '' },
            articles,
            articleRepository: repo,
        })).toEqual({ updated: 0, skipped: 1 })
        expect(await executeRegularHook({
            config: { contentRegular: '[' },
            articles,
            articleRepository: repo,
        })).toEqual({ updated: 0, skipped: 1 })
        expect(articles[0]!.content).toBe('<p>foo 123 foo 456</p>')
        expect(repo.save).not.toHaveBeenCalled()
    })

    it('空正文安全处理且不因 null 抛错', async () => {
        const repo = { save: vi.fn((items: Article[]) => Promise.resolve(items)) } as unknown as Repository<Article>
        const articles = [article({ content: null, contentSnippet: 'foo' })]
        const result = await executeRegularHook({
            config: { contentRegular: 'foo', contentReplace: 'bar' },
            articles,
            articleRepository: repo,
        })
        expect(result.updated).toBe(1)
        expect(articles[0]!.content).toBeNull()
        expect(articles[0]!.contentSnippet).toBe('bar')
    })
})
