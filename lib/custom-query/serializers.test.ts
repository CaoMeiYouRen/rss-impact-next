import { describe, expect, it } from 'vitest'
import { articleToDataItem } from './data-item'
import { serializeCustomQueryFeed } from './serializers'

const baseData = {
    title: '我的查询',
    link: 'https://rss.example.com/api/custom-query/rss/1?key=k',
    feedLink: 'https://rss.example.com/api/custom-query/rss/1?key=k',
    description: '自定义查询：我的查询',
    subtitle: '自定义查询：我的查询',
    author: 'CaoMeiYouRen',
    ttl: 300,
    lastBuildDate: new Date('2026-08-15T10:30:00.000Z').toUTCString(),
    item: [articleToDataItem({
        guid: 'https://example.com/post/1',
        link: 'https://example.com/post/1',
        title: '标题 <特殊> & 符号',
        content: '<p>正文</p>\n第二行',
        contentSnippet: '摘要',
        summary: '总结',
        pubDate: new Date('2026-08-15T10:30:00.000Z'),
        author: '作者',
        categories: ['技术', 'AI'],
        enclosureUrl: 'https://example.com/a.mp3',
        enclosureType: 'audio/mpeg',
        enclosureLength: 100,
    })],
}

describe('custom query serializers', () => {
    it('RSS 2.0 输出结构、CDATA 与精确 Content-Type', () => {
        const result = serializeCustomQueryFeed('rss2.0', baseData)
        expect(result.headers['Content-Type']).toBe('application/xml; charset=UTF-8')
        expect(result.body).toContain('<rss version="2.0"')
        expect(result.body).toContain('<title>我的查询</title>')
        expect(result.body).toContain('<title>标题 &lt;特殊&gt; &amp; 符号</title>')
        expect(result.body).toContain('<description><![CDATA[')
        expect(result.body).toContain('<content:encoded>')
        expect(result.body).toContain('<enclosure url="https://example.com/a.mp3" type="audio/mpeg" length="100" />')
        expect(result.body).toContain('<category>技术</category>')
        expect(result.body).toContain('</channel>')
    })

    it('Atom 输出结构、条目与精确 Content-Type', () => {
        const result = serializeCustomQueryFeed('atom', baseData)
        expect(result.headers['Content-Type']).toBe('application/xml; charset=UTF-8')
        expect(result.body).toContain('<feed xmlns="http://www.w3.org/2005/Atom">')
        expect(result.body).toContain('<entry>')
        expect(result.body).toContain('<title>标题 &lt;特殊&gt; &amp; 符号</title>')
        expect(result.body).toContain('<updated>')
        expect(result.body).toContain('<category term="技术" />')
        expect(result.body).toContain('<link href="https://example.com/a.mp3" rel="enclosure" type="audio/mpeg" length="100" />')
        expect(result.body).toContain('</feed>')
    })

    it('JSON Feed 输出结构、版本与精确 Content-Type', () => {
        const result = serializeCustomQueryFeed('json', baseData)
        expect(result.headers['Content-Type']).toBe('application/feed+json; charset=UTF-8')
        const parsed = JSON.parse(result.body) as {
            version: string
            title: string
            home_page_url: string
            items: { id: string, title: string, content_html: string, tags: string[], attachments: unknown[] }[]
        }
        expect(parsed.version).toBe('https://jsonfeed.org/version/1.1')
        expect(parsed.title).toBe('我的查询')
        expect(parsed.home_page_url).toBe(baseData.link)
        expect(parsed.items).toHaveLength(1)
        expect(parsed.items[0]!.title).toContain('标题')
        expect(parsed.items[0]!.content_html).toContain('正文')
        expect(parsed.items[0]!.tags).toEqual(['技术', 'AI'])
        expect(parsed.items[0]!.attachments).toHaveLength(1)
    })

    it('空 pubDate 条目安全序列化', () => {
        const data = { ...baseData, item: [articleToDataItem({ guid: 'g', title: 't', content: 'c', pubDate: null })] }
        expect(() => serializeCustomQueryFeed('rss2.0', data)).not.toThrow()
        expect(() => serializeCustomQueryFeed('atom', data)).not.toThrow()
        const json = JSON.parse(serializeCustomQueryFeed('json', data).body) as { items: { date_published?: string }[] }
        expect(json.items[0]!.date_published).toBeUndefined()
    })
})
