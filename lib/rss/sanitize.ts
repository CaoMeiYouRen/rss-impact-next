/**
 * HTML 安全过滤（DOMPurify + jsdom）
 *
 * 用于清理外部抓取的正文内容，移除脚本、事件属性、危险 URL 等 XSS 载荷。
 * jsdom 默认不执行脚本（runScripts 未开启），Node 侧使用安全。
 */

import { JSDOM } from 'jsdom'
import DOMPurify from 'dompurify'

let purify: ReturnType<typeof DOMPurify> | null = null
let domWindow: JSDOM['window'] | null = null

/** 懒加载单例 jsdom window（DOMPurify 与 htmlToSnippet 共用，避免重复创建开销） */
function getWindow(): JSDOM['window'] {
    domWindow ??= new JSDOM('').window
    return domWindow
}

/** 懒加载单例 DOMPurify（jsdom window 只需创建一次） */
function getPurify(): ReturnType<typeof DOMPurify> {
    purify ??= DOMPurify(getWindow())
    return purify
}

/**
 * 过滤 HTML 字符串，移除 XSS 载荷，返回安全 HTML
 *
 * @param html 待过滤的 HTML；空值原样返回空串
 */
export function sanitizeHtml(html: string | null | undefined): string {
    if (!html) {
        return ''
    }
    return getPurify().sanitize(html, {
        USE_PROFILES: { html: true },
    })
}

/**
 * HTML → 纯文本摘要（对齐旧版 getSnippet 行为：去除标签并截断）
 *
 * 使用单例 window 的 template 元素解析 fragment（不执行脚本、不新建 JSDOM）。
 *
 * @param maxLength 截断长度，默认 500
 */
export function htmlToSnippet(html: string | null | undefined, maxLength = 500): string {
    if (!html) {
        return ''
    }
    // 块级元素闭合处补空格，避免段落文字粘连
    const normalized = html
        .replace(/<\/(p|div|li|h[1-6]|tr|section|article|blockquote)>/gi, ' ')
        .replace(/<br\s*\/?>/gi, ' ')
    const { document } = getWindow()
    const template = document.createElement('template')
    template.innerHTML = normalized
    const text = template.content.textContent?.replace(/\s+/g, ' ').trim() ?? ''
    return text.length > maxLength ? `${text.slice(0, maxLength)}…` : text
}
