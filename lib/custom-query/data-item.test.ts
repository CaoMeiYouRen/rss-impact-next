import { describe, expect, it } from 'vitest'
import { articleToDataItem } from './data-item'

describe('articleToDataItem', () => {
    it('转换文章字段并生成 HTML/纯文本内容', () => {
        const item = articleToDataItem({
            guid: 'https://example.com/post/1',
            link: 'https://example.com/post/1',
            title: '标题',
            content: '<p>正文</p>\n第二行',
            contentSnippet: '摘要文本',
            summary: '总结',
            pubDate: new Date('2026-08-15T10:30:00.000Z'),
            author: '作者',
            categories: ['技术'],
            enclosureUrl: 'https://example.com/a.mp3',
            enclosureType: 'audio/mpeg',
            enclosureLength: 100,
        })
        expect(item.id).toBe('https://example.com/post/1')
        expect(item.content.html).toContain('<p>正文</p><br>第二行')
        expect(item.content.text).toBe('摘要文本')
        expect(item.description).toContain('<p>正文</p><br>第二行')
        expect(item.pubDate).toBe(new Date('2026-08-15T10:30:00.000Z').toUTCString())
        expect(item.updated).toBe(item.pubDate)
        expect(item.enclosure_url).toBe('https://example.com/a.mp3')
        expect(item.category).toEqual(['技术'])
    })

    it('空 pubDate 安全省略日期字段', () => {
        const item = articleToDataItem({ guid: 'g', title: 't', content: 'c', pubDate: null })
        expect(item.pubDate).toBeUndefined()
        expect(item.updated).toBeUndefined()
        expect(() => articleToDataItem({ guid: 'g', title: 't', pubDate: 'invalid-date' })).not.toThrow()
    })

    it('useAiSummary/appendAiSummary 影响摘要与正文', () => {
        const base = {
            guid: 'g',
            title: '标题',
            content: '<p>正文</p>',
            contentSnippet: '摘要',
            summary: '原总结',
            aiSummary: 'AI 总结',
            pubDate: new Date('2026-08-15T10:30:00.000Z'),
        }
        expect(articleToDataItem(base, { useAiSummary: true }).summary).toBe('AI 总结')
        const appended = articleToDataItem(base, { appendAiSummary: true })
        expect(appended.content.html).toContain('AI 输出：')
        expect(appended.content.html).toContain('AI 总结')
        expect(appended.content.text).toContain('AI 输出：')
    })
})
