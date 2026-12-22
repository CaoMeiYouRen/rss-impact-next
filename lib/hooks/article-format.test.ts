import { describe, expect, it } from 'vitest'
import {
    articleItemFormat,
    articlesFormat,
    collapseWhitespace,
    htmlToMarkdown,
    mdToCqcode,
    splitStringWithLineBreak,
} from './article-format'

const sample = {
    title: '测试标题...',
    content: '<h2>小标题</h2><p>正文 <b>加粗</b> <a href="https://example.com/post">链接</a></p>',
    contentSnippet: '纯文本摘要',
    summary: '文章摘要',
    aiSummary: 'AI 总结',
    author: '作者甲',
    enclosureUrl: 'https://example.com/file.torrent',
    link: 'https://example.com/post',
    pubDate: new Date('2026-08-15T10:30:00.000Z'),
}

describe('article-format', () => {
    it('collapseWhitespace 合并空白', () => {
        expect(collapseWhitespace('  a \n\t b  ')).toBe('a b')
        expect(collapseWhitespace(null)).toBe('')
    })

    it('htmlToMarkdown 转换常见标签并去除脚本', () => {
        const markdown = htmlToMarkdown('<script>alert(1)</script><h2>标题</h2><p>正文 <b>加粗</b> <a href="https://example.com">链接</a></p><img src="https://example.com/a.png" alt="图" /><ul><li>条目</li></ul>')
        expect(markdown).not.toContain('alert')
        expect(markdown).toContain('## 标题')
        expect(markdown).toContain('**加粗**')
        expect(markdown).toContain('[链接](https://example.com)')
        expect(markdown).toContain('![图](https://example.com/a.png)')
        expect(markdown).toContain('- 条目')
        // 属性顺序/额外属性与越界数字实体安全处理
        const complex = htmlToMarkdown('<a class="x" target="_blank" href="https://example.com/a">链接</a> &#65; &#99999999; &#x110000; &#xD800;')
        expect(complex).toContain('[链接](https://example.com/a)')
        expect(complex).toContain('A')
        expect(complex).toContain('&#99999999;')
        expect(complex).toContain('&#x110000;')
        expect(complex).toContain('&#xD800;')
    })

    it('articleItemFormat 默认 HTML 模式与标题去重', () => {
        const result = articleItemFormat(sample)
        expect(result.title).toBe('测试标题')
        expect(result.text).toContain('测试标题')
        expect(result.text).toContain('正文 <b>加粗</b>')
        expect(result.text).toContain('作者：作者甲')
        expect(result.text).toContain('资源链接：https://example.com/file.torrent')
        expect(result.text).toContain('链接：https://example.com/post')
        expect(result.text).toContain('时间：')
        // 正文已包含标题时不重复
        const same = articleItemFormat({ ...sample, title: '正文' })
        expect(same.text.startsWith('<h2>')).toBe(true)
        expect(same.text.match(/正文/g)).toHaveLength(1)
    })

    it('支持 snippet/onlySummary/AI 摘要与 Markdown 模式', () => {
        expect(articleItemFormat(sample, { isSnippet: true }).text).toContain('纯文本摘要')
        expect(articleItemFormat(sample, { onlySummary: true }).text).toContain('文章摘要')
        expect(articleItemFormat(sample, { onlySummary: true, useAiSummary: true }).text).toContain('AI 总结')
        const appended = articleItemFormat(sample, { isSnippet: true, appendAiSummary: true }).text
        expect(appended).toContain('AI 输出：\nAI 总结')
        const markdown = articleItemFormat(sample, { isMarkdown: true }).text
        expect(markdown).toContain('## 小标题')
        expect(markdown).toContain('链接：[https://example.com/post](https://example.com/post)')
        expect(markdown).toContain('\n\n')
    })

    it('空 pubDate 安全处理且多篇合并', () => {
        const noDate = articleItemFormat({ ...sample, pubDate: null })
        expect(noDate.text).not.toContain('时间：')
        expect(noDate.date).toBe('')
        const merged = articlesFormat([sample, { ...sample, title: '第二篇' }])
        expect(merged).toContain('测试标题')
        expect(merged).toContain('第二篇')
        const mergedMarkdown = articlesFormat([sample, sample], { isMarkdown: true })
        expect(mergedMarkdown).toContain('---')
    })

    it('splitStringWithLineBreak 优先在换行处切分并保留原文', () => {
        const text = '第一行内容\n第二行内容比较长\n第三行'
        const chunks = splitStringWithLineBreak(text, 8)
        expect(chunks.length).toBeGreaterThan(1)
        expect(chunks.join('')).toBe(text)
        expect(chunks[0]!.endsWith('\n')).toBe(true)
        expect(splitStringWithLineBreak('', 10)).toEqual([''])
        expect(splitStringWithLineBreak('abc', 0)).toEqual(['abc'])
    })

    it('mdToCqcode 转换图片并还原重复链接', () => {
        const output = mdToCqcode('图片 ![图](https://example.com/a.png) 链接 [https://example.com](https://example.com)')
        expect(output).toContain('[CQ:image,file=https://example.com/a.png,cache=0]')
        expect(output).toContain('https://example.com')
        expect(output).not.toContain('[https://example.com](https://example.com)')
    })
})
