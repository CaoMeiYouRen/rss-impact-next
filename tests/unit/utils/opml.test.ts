import { describe, expect, it } from 'vitest'
import { OpmlParseError, parseOpml, serializeOpml } from '@/lib/rss/opml'

describe('OPML 解析与序列化', () => {
    const sample = `<?xml version="1.0" encoding="UTF-8"?>
<opml version="2.0">
  <head><title>My Feeds</title></head>
  <body>
    <outline text="技术">
      <outline text="Example &amp; Blog" type="rss" xmlUrl="https://example.com/feed.xml" htmlUrl="https://example.com" />
      <outline text="Nested">
        <outline text="Nested Feed" type="rss" xmlUrl="https://nested.example.com/rss" />
      </outline>
    </outline>
    <outline text="Uncategorized Feed" type="rss" xmlUrl="https://plain.example.com/atom.xml" />
  </body>
</opml>`

    it('解析分类、嵌套分类与顶层订阅源', () => {
        const parsed = parseOpml(sample)
        expect(parsed.title).toBe('My Feeds')
        expect(parsed.items).toEqual([
            {
                title: 'Example & Blog',
                xmlUrl: 'https://example.com/feed.xml',
                htmlUrl: 'https://example.com',
                categoryName: '技术',
            },
            {
                title: 'Nested Feed',
                xmlUrl: 'https://nested.example.com/rss',
                htmlUrl: undefined,
                categoryName: 'Nested',
            },
            {
                title: 'Uncategorized Feed',
                xmlUrl: 'https://plain.example.com/atom.xml',
                htmlUrl: undefined,
                categoryName: undefined,
            },
        ])
    })

    it('拒绝空内容、非法 XML 与非 opml 根节点', () => {
        expect(() => parseOpml('')).toThrow(OpmlParseError)
        expect(() => parseOpml('<not-xml')).toThrow(OpmlParseError)
        expect(() => parseOpml('<root/>')).toThrow(OpmlParseError)
    })

    it('拒绝超过嵌套深度上限的 OPML', () => {
        let xml = '<?xml version="1.0"?><opml version="2.0"><body>'
        for (let i = 0; i < 8; i++) {
            xml += `<outline text="L${i}">`
        }
        xml += '<outline text="deep" type="rss" xmlUrl="https://deep.example.com/feed.xml" />'
        for (let i = 0; i < 8; i++) {
            xml += '</outline>'
        }
        xml += '</body></opml>'
        expect(() => parseOpml(xml)).toThrow(OpmlParseError)
    })

    it('序列化按分类分组并转义特殊字符，可被重新解析', () => {
        const xml = serializeOpml([
            { name: '技术 & 工具', feeds: [{ title: 'A <B>', url: 'https://a.example.com/feed?x=1&y=2' }] },
            { name: null, feeds: [{ title: 'Plain', url: 'https://plain.example.com/rss' }] },
            { name: '空分类', feeds: [] },
        ])
        expect(xml).toContain('version="2.0"')
        expect(xml).toContain('A &lt;B&gt;')
        expect(xml).toContain('x=1&amp;y=2')
        expect(xml).not.toContain('空分类')
        const parsed = parseOpml(xml)
        expect(parsed.items.map((item) => item.xmlUrl)).toEqual([
            'https://a.example.com/feed?x=1&y=2',
            'https://plain.example.com/rss',
        ])
        expect(parsed.items[0]?.categoryName).toBe('技术 & 工具')
    })
})
