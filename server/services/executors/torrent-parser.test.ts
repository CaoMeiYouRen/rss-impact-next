import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { buildMagnetUri, parseMagnetUri, parseTorrentBuffer } from './torrent-parser'

function bencode(value: unknown): Buffer {
    if (typeof value === 'number') {
        return Buffer.from(`i${value}e`)
    }
    if (typeof value === 'string') {
        const bytes = Buffer.from(value, 'utf8')
        return Buffer.concat([Buffer.from(`${bytes.length}:`), bytes])
    }
    if (Array.isArray(value)) {
        return Buffer.concat([Buffer.from('l'), ...value.map(bencode), Buffer.from('e')])
    }
    if (value && typeof value === 'object') {
        const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b))
        return Buffer.concat([
            Buffer.from('d'),
            ...entries.flatMap(([key, item]) => [bencode(key), bencode(item)]),
            Buffer.from('e'),
        ])
    }
    throw new Error('unsupported')
}

function makeTorrent(overrides: Record<string, unknown> = {}): { buffer: Buffer, hash: string } {
    const info = {
        name: '测试种子',
        length: 2048,
        'piece length': 16384,
        pieces: '01234567890123456789',
        ...((overrides.info as Record<string, unknown>) ?? {}),
    }
    const dict = {
        announce: 'https://tracker.example.com/announce',
        info,
        ...Object.fromEntries(Object.entries(overrides).filter(([key]) => key !== 'info')),
    }
    // 按 bencode 字典键排序后重新构造 info 原始区间
    const top = bencode(dict)
    const hash = createHash('sha1').update(bencode(info)).digest('hex')
    return { buffer: top, hash }
}

describe('torrent-parser', () => {
    it('解析 40 位十六进制与 32 位 base32 magnet', () => {
        const hex = 'a'.repeat(40)
        const parsed = parseMagnetUri(`magnet:?xt=urn:btih:${hex}&dn=${encodeURIComponent('名称')}&xl=1234&tr=${encodeURIComponent('https://t.example.com')}`)
        expect(parsed).toEqual({ hash: hex, name: '名称', size: 1234, tracker: 'https://t.example.com' })
        const base32 = parseMagnetUri('magnet:?xt=urn:btih:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA')
        expect(base32?.hash).toMatch(/^[0-9a-f]{40}$/)
        expect(parseMagnetUri('https://example.com/a.torrent')).toBeNull()
        expect(parseMagnetUri('magnet:?dn=no-hash')).toBeNull()
    })

    it('解析 .torrent 二进制计算 infoHash/名称/大小/tracker', () => {
        const { buffer, hash } = makeTorrent()
        const parsed = parseTorrentBuffer(buffer)
        expect(parsed.hash).toBe(hash)
        expect(parsed.name).toBe('测试种子')
        expect(parsed.size).toBe(2048)
        expect(parsed.tracker).toBe('https://tracker.example.com/announce')
        expect(parseTorrentBuffer(bencode({ info: { name: 'multi', files: [{ length: 10 }, { length: 20 }] } })).size).toBe(30)
        expect(() => parseTorrentBuffer(Buffer.from('invalid'))).toThrow('无效的种子文件')
    })

    it('生成 magnet URI', () => {
        const uri = buildMagnetUri({ hash: 'b'.repeat(40), name: '名称', size: 100, tracker: 'https://t' })
        expect(uri).toContain(`xt=urn:btih:${'b'.repeat(40)}`)
        expect(uri).toContain(`dn=${encodeURIComponent('名称')}`)
        expect(uri).toContain('xl=100')
        expect(uri).toContain(`tr=${encodeURIComponent('https://t')}`)
    })
})
