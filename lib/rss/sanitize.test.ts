import { describe, it, expect } from 'vitest'
import { htmlToSnippet, sanitizeHtml } from './sanitize'

describe('sanitizeHtml', () => {
    it('移除 script 标签', () => {
        const result = sanitizeHtml('<p>正常</p><script>alert(1)</script>')
        expect(result).toContain('<p>正常</p>')
        expect(result).not.toContain('<script')
        expect(result).not.toContain('alert(1)')
    })

    it('移除事件属性（onerror）', () => {
        const result = sanitizeHtml('<img src="x" onerror="alert(2)">')
        expect(result).not.toContain('onerror')
        expect(result).not.toContain('alert(2)')
    })

    it('净化 javascript: 协议链接', () => {
        const result = sanitizeHtml('<a href="javascript:alert(3)">点我</a>')
        expect(result).not.toContain('javascript:')
    })

    it('保留正常 HTML 结构与属性', () => {
        const result = sanitizeHtml('<p>正文 <b>加粗</b> <a href="https://example.com/x">链接</a></p><img src="https://example.com/a.png" alt="图">')
        expect(result).toContain('<p>正文 <b>加粗</b>')
        expect(result).toContain('href="https://example.com/x"')
        expect(result).toContain('src="https://example.com/a.png"')
    })

    it('空值返回空串', () => {
        expect(sanitizeHtml(null)).toBe('')
        expect(sanitizeHtml(undefined)).toBe('')
        expect(sanitizeHtml('')).toBe('')
    })
})

describe('htmlToSnippet', () => {
    it('HTML 转纯文本并压缩空白', () => {
        expect(htmlToSnippet('<p>第一段</p><p>第二段</p>')).toBe('第一段 第二段')
    })

    it('超过 maxLength 截断并追加省略号', () => {
        const long = `<p>${'a'.repeat(600)}</p>`
        const snippet = htmlToSnippet(long, 500)
        expect(snippet).toHaveLength(501)
        expect(snippet.endsWith('…')).toBe(true)
    })

    it('空值返回空串', () => {
        expect(htmlToSnippet(null)).toBe('')
        expect(htmlToSnippet('')).toBe('')
    })
})
