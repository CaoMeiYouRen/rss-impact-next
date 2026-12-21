import { readFileSync } from 'node:fs'
import { describe, it, expect } from 'vitest'
import { contentHash, normalizeFeed, normalizeGuid, normalizePubDate, parseFeed } from './parser'
import type { RawFeed } from './types'

const basicRss = readFileSync(new URL('../../test/fixtures/rss/basic-rss.xml', import.meta.url), 'utf-8')
const atomFeed = readFileSync(new URL('../../test/fixtures/rss/atom-feed.xml', import.meta.url), 'utf-8')
const edgeItems = readFileSync(new URL('../../test/fixtures/rss/edge-items.xml', import.meta.url), 'utf-8')

describe('normalizeGuid', () => {
    it('guid 为 URL 时优先使用 guid', () => {
        expect(normalizeGuid({ guid: 'https://example.com/a' })).toBe('https://example.com/a')
    })

    it('guid 非 URL（如 freshrss 时间戳）时回退到 link', () => {
        expect(normalizeGuid({ guid: '1720000000', link: 'https://example.com/b' })).toBe('https://example.com/b')
    })

    it('无 guid 时使用 link', () => {
        expect(normalizeGuid({ link: 'https://example.com/c' })).toBe('https://example.com/c')
    })

    it('无 guid/link 时回退到 comments', () => {
        expect(normalizeGuid({ comments: 'https://example.com/comments' })).toBe('https://example.com/comments')
    })

    it('无任何 URL 标识时使用内容哈希兜底（hash: 前缀 + sha1）', () => {
        const guid = normalizeGuid({ title: '标题', content: '正文' })
        expect(guid).toMatch(/^hash:[0-9a-f]{40}$/)
    })

    it('内容相同的条目哈希相同（可去重）', () => {
        const a = normalizeGuid({ title: '相同标题', content: '相同正文' })
        const b = normalizeGuid({ title: '相同标题', content: '相同正文' })
        expect(a).toBe(b)
    })

    it('内容不同的条目哈希不同', () => {
        const a = normalizeGuid({ title: '标题A', content: '正文A' })
        const b = normalizeGuid({ title: '标题B', content: '正文B' })
        expect(a).not.toBe(b)
    })
})

describe('contentHash', () => {
    it('空条目哈希为空串的 sha1（仍稳定）', () => {
        expect(contentHash({})).toMatch(/^hash:[0-9a-f]{40}$/)
    })
})

describe('normalizePubDate', () => {
    it('正常时间原样返回', () => {
        const date = new Date('2026-08-15T10:30:00.000Z')
        expect(normalizePubDate(date)).toBe(date)
    })

    it('未来时间（超过当前 5 分钟）回退为当前时间', () => {
        const future = new Date(Date.now() + 60 * 60 * 1000)
        const result = normalizePubDate(future)
        expect(result).toBeInstanceOf(Date)
        expect(result!.getTime()).toBeGreaterThanOrEqual(Date.now() - 1000)
    })

    it('1970 之前的远古时间置空', () => {
        expect(normalizePubDate(new Date('1950-01-01T00:00:00.000Z'))).toBeNull()
    })

    it('无效时间（NaN）置空', () => {
        expect(normalizePubDate(new Date('invalid'))).toBeNull()
    })

    it('空值置空', () => {
        expect(normalizePubDate(null)).toBeNull()
        expect(normalizePubDate(undefined)).toBeNull()
    })
})

describe('parseFeed', () => {
    it('解析 RSS 2.0：元信息与条目字段', async () => {
        const feed = await parseFeed(basicRss)
        expect(feed.title).toBe('测试订阅源')
        expect(feed.description).toBe('用于单元测试的示例订阅源')
        expect(feed.imageUrl).toBe('https://example.com/logo.png')
        expect(feed.items).toHaveLength(2)

        const first = feed.items[0]!
        expect(first.guid).toBe('https://example.com/posts/1')
        expect(first.title).toBe('第一篇文章')
        // content:encoded 优先作为正文
        expect(first.content).toBe('<p>这是正文内容 <b>加粗</b></p>')
        expect(first.contentSnippet).toBe('这是正文内容 加粗')
        expect(first.author).toBe('author@example.com (测试作者)')
        expect(first.categories).toEqual(['技术', 'AI'])
        expect(first.pubDate?.toISOString()).toBe('2026-08-15T10:30:00.000Z')
        // parser 层保留原始 XML 属性（length 为字符串），mapper 层负责 number 转换
        expect(first.enclosure).toEqual({
            url: 'https://example.com/files/1.torrent',
            length: '1024',
            type: 'application/x-bittorrent',
        })

        const second = feed.items[1]!
        expect(second.title).toBe('第二篇文章')
        expect(second.content).toBeNull()
    })

    it('解析 Atom：id 非 URL 时 link 兜底，author 从 entry 解析', async () => {
        const feed = await parseFeed(atomFeed)
        expect(feed.title).toBe('Atom 测试源')
        expect(feed.items).toHaveLength(1)

        const item = feed.items[0]!
        // urn:uuid 非 URL → 使用 link 作为 guid
        expect(item.guid).toBe('https://example.com/atom/1')
        expect(item.title).toBe('Atom 文章')
        expect(item.content).toContain('Atom 正文内容')
        expect(item.summary).toBe('Atom 摘要')
        expect(item.pubDate?.toISOString()).toBe('2026-08-15T08:30:00.000Z')
        expect(item.author).toBe('Atom 作者')
    })

    it('解析边界用例：GUID 优先级、时间归一化、torrent 兜底', async () => {
        const feed = await parseFeed(edgeItems)
        expect(feed.items).toHaveLength(6)

        // guid 非 URL → link 兜底
        expect(feed.items[0]!.guid).toBe('https://example.com/edge/1')
        // 无 guid → link 兜底
        expect(feed.items[1]!.guid).toBe('https://example.com/edge/2')
        // 无 guid 无 link → 内容哈希
        expect(feed.items[2]!.guid).toMatch(/^hash:/)
        // 未来时间 → 归一化为当前时间
        expect(feed.items[3]!.pubDate!.getTime()).toBeGreaterThanOrEqual(Date.now() - 1000)
        // 远古时间 → 置空
        expect(feed.items[4]!.pubDate).toBeNull()
        // torrent 链接（enclosure 由 mapper 兜底）
        expect(feed.items[5]!.link).toBe('https://nyaa.example.com/download/1.torrent')
    })

    it('非法 XML 抛出错误', async () => {
        await expect(parseFeed('not xml at all')).rejects.toThrow()
    })

    it('空 channel 返回空 items', async () => {
        const feed = await parseFeed('<rss version="2.0"><channel><title>空源</title></channel></rss>')
        expect(feed.items).toEqual([])
        expect(feed.title).toBe('空源')
    })
})

describe('normalizeFeed', () => {
    it('直接规范化原始输出（字符串 trim）', () => {
        const raw = {
            title: '  测试  ',
            items: [{ title: '  条目  ', pubDate: '2026-08-15T10:00:00.000Z' }],
        } as unknown as RawFeed
        const feed = normalizeFeed(raw)
        expect(feed.title).toBe('测试')
        expect(feed.items[0]!.title).toBe('条目')
    })

    it('非 http(s) 的频道 imageUrl 被置空', async () => {
        const feed = await parseFeed('<rss version="2.0"><channel><title>图标源</title><image><url>javascript:alert(1)</url></image></channel></rss>')
        expect(feed.imageUrl).toBeNull()
    })

    it('超过最大条目数时截断，避免超大 Feed 造成写入放大', async () => {
        const items = Array.from({ length: 1005 }, (_, index) => `<item><title>i${index}</title><guid>https://example.com/${index}</guid></item>`).join('')
        const feed = await parseFeed(`<rss version="2.0"><channel><title>大源</title>${items}</channel></rss>`)
        expect(feed.items).toHaveLength(1000)
    })
})
