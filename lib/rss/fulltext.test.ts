process.env.ALLOW_PRIVATE_FEED_URLS = 'true'
import { readFileSync } from 'node:fs'
import { describe, it, expect } from 'vitest'
import { extractFullText } from './fulltext'

const articlePage = readFileSync(new URL('../../test/fixtures/html/article-page.html', import.meta.url), 'utf-8')

describe('extractFullText', () => {
    it('提取正文容器内容并剔除噪音节点', () => {
        const result = extractFullText(articlePage, 'https://example.com/posts/1')
        expect(result.content).toContain('第一段正文内容')
        expect(result.content).toContain('第二段正文内容')
        expect(result.content).toContain('<b>加粗</b>')
        // 噪音节点被剔除
        expect(result.content).not.toContain('导航内容')
        expect(result.content).not.toContain('侧栏内容')
        expect(result.content).not.toContain('页脚内容')
        // 脚本被移除（XSS 过滤）
        expect(result.content).not.toContain('<script')
        expect(result.content).not.toContain('alert')
        // 正文章节保留
        expect(result.content).toContain('正文大标题')
    })

    it('提取 meta 信息：author / excerpt / datePublished', () => {
        const result = extractFullText(articlePage, 'https://example.com/posts/1')
        expect(result.author).toBe('全文作者')
        expect(result.excerpt).toBe('全文摘要描述')
        expect(result.datePublished).toBe('2026-08-15T12:00:00Z')
    })

    it('标题限定在正文容器内（站点级 h1 不被采用）', () => {
        const result = extractFullText(articlePage, 'https://example.com/posts/1')
        expect(result.title).toBe('正文大标题')
        expect(result.title).not.toBe('站点级标题（不应被采用）')
    })

    it('无正文容器时返回空对象', () => {
        const result = extractFullText('<html><body><nav>只有导航</nav></body></html>', 'https://example.com/x')
        // body 兜底容器存在但无正文内容：content 为空串/空值（消费方对空正文容错，不采用）
        expect(result.content).toBeFalsy()
    })

    it('无 article 时回退到 main / body', () => {
        const result = extractFullText('<html><body><main><p>main 正文</p></main></body></html>', 'https://example.com/y')
        expect(result.content).toContain('main 正文')
    })
})
