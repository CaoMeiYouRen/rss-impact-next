import { describe, it, expect } from 'vitest'
import { rssItemToArticleInput } from './article-mapper'
import type { RssItem } from './types'

describe('rssItemToArticleInput', () => {
    it('基本字段映射', () => {
        const item: RssItem = {
            guid: 'https://example.com/posts/1',
            link: 'https://example.com/posts/1',
            title: '文章标题',
            content: '<p>正文</p>',
            contentSnippet: '正文',
            summary: '摘要',
            pubDate: new Date('2026-08-15T10:00:00.000Z'),
            author: '作者',
            categories: ['技术'],
        }
        expect(rssItemToArticleInput(item)).toEqual({
            guid: 'https://example.com/posts/1',
            link: 'https://example.com/posts/1',
            title: '文章标题',
            content: '<p>正文</p>',
            contentSnippet: '正文',
            summary: '摘要',
            pubDate: new Date('2026-08-15T10:00:00.000Z'),
            author: '作者',
            categories: ['技术'],
            enclosureUrl: null,
            enclosureType: null,
            enclosureLength: null,
        })
    })

    it('条目无作者时使用频道作者兜底', () => {
        const item: RssItem = { guid: 'https://example.com/posts/2' }
        expect(rssItemToArticleInput(item, '频道作者').author).toBe('频道作者')
    })

    it('link 缺失但 guid 为 URL 时以 guid 兜底为 link', () => {
        const item: RssItem = { guid: 'https://example.com/posts/3' }
        expect(rssItemToArticleInput(item).link).toBe('https://example.com/posts/3')
    })

    it('guid 非 URL 且无 link 时 link 为 null', () => {
        const item: RssItem = { guid: 'hash:abc', title: '纯内容' }
        expect(rssItemToArticleInput(item).link).toBeNull()
    })

    it('torrent 链接无 enclosure 时自动补充 application/x-bittorrent', () => {
        const item: RssItem = {
            guid: 'https://nyaa.example.com/download/1.torrent',
            link: 'https://nyaa.example.com/download/1.torrent',
        }
        const input = rssItemToArticleInput(item)
        expect(input.enclosureUrl).toBe('https://nyaa.example.com/download/1.torrent')
        expect(input.enclosureType).toBe('application/x-bittorrent')
    })

    it('enclosure length 字符串转为 number，URL 规范化', () => {
        const item: RssItem = {
            guid: 'https://example.com/posts/4',
            link: 'https://example.com/posts/4',
            enclosure: { url: 'https://example.com/files/a.torrent', length: '2048', type: 'application/x-bittorrent' },
        }
        const input = rssItemToArticleInput(item)
        expect(input.enclosureUrl).toBe('https://example.com/files/a.torrent')
        expect(input.enclosureType).toBe('application/x-bittorrent')
        expect(input.enclosureLength).toBe(2048)
    })

    it('enclosure length 空字符串不转换（保持 null）', () => {
        const item: RssItem = {
            guid: 'https://example.com/posts/5',
            enclosure: { url: 'magnet:?xt=urn:btih:abc', length: '' },
        }
        const input = rssItemToArticleInput(item)
        expect(input.enclosureUrl).toBe('magnet:?xt=urn:btih:abc')
        expect(input.enclosureLength).toBeNull()
    })

    it('非 http(s)/magnet 协议的 enclosure 被丢弃', () => {
        const item: RssItem = {
            guid: 'https://example.com/posts/7',
            enclosure: { url: 'javascript:alert(1)', type: 'text/html' },
        }
        const input = rssItemToArticleInput(item)
        expect(input.enclosureUrl).toBeNull()
        expect(input.enclosureType).toBeNull()
    })

    it('enclosure 缺失时字段为 null', () => {
        const item: RssItem = { guid: 'https://example.com/posts/6' }
        const input = rssItemToArticleInput(item)
        expect(input.enclosureUrl).toBeNull()
        expect(input.enclosureType).toBeNull()
        expect(input.enclosureLength).toBeNull()
    })
})
