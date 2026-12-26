process.env.ALLOW_PRIVATE_FEED_URLS = 'true'
import { readFileSync } from 'node:fs'
import { describe, it, expect, vi } from 'vitest'
vi.mock('./fetcher', () => ({
    fetchUrl: vi.fn(() => Promise.reject(new Error('网络不应被调用'))),
}))
import { fetchUrl } from './fetcher'
import { extract, extractFullText, MAX_EXTRACT_HTML_LENGTH } from './fulltext'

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

    it('extract 为纯函数：同步返回且不触发网络请求', () => {
        const result = extract(articlePage, 'https://unreachable.invalid/posts/1')
        expect(result).not.toBeInstanceOf(Promise)
        expect(result.content).toContain('第一段正文内容')
        expect(result.author).toBe('全文作者')
        expect(fetchUrl).not.toHaveBeenCalled()
    })

    it('无 article/main 时按内容密度评分选择正文容器，排除侧栏与导航', () => {
        const html = `<html><head><title>评分页标题</title></head><body>
            <nav><a href="/a">导航一</a><a href="/b">导航二</a></nav>
            <div class="sidebar"><p>侧栏推荐内容</p><p>热门文章列表</p></div>
            <div class="content-body">
                <p>第一段正文，包含足够多的文字用于内容质量评分。</p>
                <p>第二段正文，继续补充文章内容与标点，帮助识别主要正文区域。</p>
            </div>
            <footer>页脚内容</footer>
        </body></html>`
        const result = extract(html, 'https://example.com/scored')
        expect(result.content).toContain('第一段正文')
        expect(result.content).toContain('第二段正文')
        expect(result.content).not.toContain('侧栏推荐内容')
        expect(result.content).not.toContain('导航一')
        expect(result.title).toBe('评分页标题')
    })

    it('存在 article 时优先语义容器，长侧栏与评论不压过正文', () => {
        const sidebar = '<div class="sidebar"><p>侧栏推荐内容</p><p>侧栏热门列表</p></div>'.repeat(12)
        const comments = '<div id="comments"><p>评论区内容</p><p>评论区回复</p></div>'.repeat(12)
        const html = `<html><head><title>页面标题</title></head><body>
            <article><h1>正文标题</h1><p>第一段正文内容，包含足够文字。</p><p>第二段正文内容，继续说明。</p></article>
            ${sidebar}${comments}
        </body></html>`
        const result = extract(html, 'https://example.com/article')
        expect(result.title).toBe('正文标题')
        expect(result.content).toContain('第一段正文内容')
        expect(result.content).not.toContain('侧栏推荐内容')
        expect(result.content).not.toContain('评论区内容')
    })

    it('空 h1 不会阻断标题回退到 document.title', () => {
        const html = '<html><head><title>页面标题</title></head><body><article><h1>  </h1><p>正文内容</p></article></body></html>'
        const result = extract(html, 'https://example.com/empty-h1')
        expect(result.title).toBe('页面标题')
    })

    it('代码块内的注释类节点不被当作评论噪音删除', () => {
        const html = `<html><body><article><h1>代码文章</h1>
            <p>正文内容足够长，用于验证代码块中的注释节点保留行为。</p>
            <pre><code><span class="comment">// 代码注释</span><span>const a = 1</span></code></pre>
        </article></body></html>`
        const result = extract(html, 'https://example.com/code')
        expect(result.content).toContain('// 代码注释')
        expect(result.content).toContain('const a = 1')
    })

    it('负向签名 article 卡片被清理，正文回退到 main', () => {
        const html = `<html><head><title>主内容页</title></head><body>
            <main><p>主内容第一段，包含足够正文文字。</p><p>主内容第二段，继续说明文章主题。</p></main>
            <article class="related-article"><p>推荐卡片内容不应出现</p></article>
        </body></html>`
        const result = extract(html, 'https://example.com/main-page')
        expect(result.content).toContain('主内容第一段')
        expect(result.content).not.toContain('推荐卡片内容')
    })

    it('含侧栏字样的布局包裹容器不整体删除正文 article', () => {
        const html = `<html><head><title>布局页</title></head><body>
            <div class="content-with-sidebar">
                <article><h1>布局内正文</h1><p>第一段正文内容。</p><p>第二段正文内容。</p></article>
                <div class="sidebar"><p>侧栏内容</p></div>
            </div>
        </body></html>`
        const result = extract(html, 'https://example.com/layout')
        expect(result.content).toContain('第一段正文内容')
        expect(result.content).not.toContain('侧栏内容')
    })

    it('超过最大 HTML 长度上限时返回空对象', () => {
        expect(extract('a'.repeat(MAX_EXTRACT_HTML_LENGTH + 1), 'https://example.com/huge')).toEqual({})
        expect(extract('<article><p>正常长度内容</p></article>', 'https://example.com/ok').content).toContain('正常长度内容')
    })

    it('保留中文与 HTML 实体，并解析相对链接为绝对地址', () => {
        const html = `<html><body><article><h1>标题 &amp; 测试</h1>
            <p>中文内容 &lt;保留&gt;</p>
            <p><a href="/post/2">相对链接</a><img src="img/a.png"></p>
        </article></body></html>`
        const result = extract(html, 'https://example.com/posts/1')
        expect(result.title).toBe('标题 & 测试')
        expect(result.content).toContain('中文内容 &lt;保留&gt;')
        expect(result.content).toContain('https://example.com/post/2')
        expect(result.content).toContain('https://example.com/posts/img/a.png')
    })
})
