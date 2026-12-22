/**
 * 磁力链接与 .torrent 种子最小解析（无额外依赖）
 */
import { createHash } from 'node:crypto'

export interface ParsedTorrent {
    hash: string
    name: string
    size: number
    tracker?: string
}

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

function base32ToHex(input: string): string | null {
    const cleaned = input.toUpperCase().replace(/[=]+$/u, '')
    if (!/^[A-Z2-7]+$/u.test(cleaned)) {
        return null
    }
    let bits = ''
    for (const char of cleaned) {
        const index = BASE32_ALPHABET.indexOf(char)
        if (index < 0) {
            return null
        }
        bits += index.toString(2).padStart(5, '0')
    }
    const bytes: number[] = []
    for (let i = 0; i + 8 <= bits.length; i += 8) {
        bytes.push(Number.parseInt(bits.slice(i, i + 8), 2))
    }
    if (bytes.length !== 20) {
        return null
    }
    return Buffer.from(bytes).toString('hex')
}

/** 解析 magnet URI，提取 infoHash/名称/大小/首个 tracker */
export function parseMagnetUri(uri: string): ParsedTorrent | null {
    if (!/^magnet:\?/i.test(uri)) {
        return null
    }
    const query = uri.slice(uri.indexOf('?') + 1)
    let hash = ''
    let name = ''
    let size = 0
    let tracker: string | undefined
    for (const part of query.split('&')) {
        const [rawKey, rawValue] = part.split('=')
        if (!rawKey || rawValue === undefined) {
            continue
        }
        const key = decodeURIComponent(rawKey)
        const value = decodeURIComponent(rawValue)
        if (key === 'xt' && value.toLowerCase().startsWith('urn:btih:')) {
            const rawHash = value.slice(value.lastIndexOf(':') + 1)
            if (/^[0-9a-f]{40}$/i.test(rawHash)) {
                hash = rawHash.toLowerCase()
            } else if (/^[a-z2-7]{32}$/i.test(rawHash)) {
                hash = base32ToHex(rawHash) ?? ''
            }
        } else if (key === 'dn' && !name) {
            name = value
        } else if (key === 'xl' && !size) {
            const parsed = Number(value)
            if (Number.isFinite(parsed) && parsed >= 0) {
                size = parsed
            }
        } else if (key === 'tr' && !tracker) {
            tracker = value
        }
    }
    if (!hash) {
        return null
    }
    return { hash, name, size, tracker }
}

interface BencodeResult {
    value: unknown
    next: number
}

function decodeBencode(buffer: Buffer, offset: number): BencodeResult {
    const marker = buffer[offset]
    if (marker === undefined) {
        throw new Error('无效的种子文件')
    }
    if (marker === 105) { // i
        const end = buffer.indexOf(101, offset + 1) // e
        if (end < 0) {
            throw new Error('无效的种子文件')
        }
        const text = buffer.subarray(offset + 1, end).toString('ascii')
        const value = Number(text)
        if (!Number.isFinite(value)) {
            throw new Error('无效的种子文件')
        }
        return { value, next: end + 1 }
    }
    if (marker === 108) { // l
        const list: unknown[] = []
        let cursor = offset + 1
        while (buffer[cursor] !== 101) { // e
            if (cursor >= buffer.length) {
                throw new Error('无效的种子文件')
            }
            const item = decodeBencode(buffer, cursor)
            list.push(item.value)
            cursor = item.next
        }
        return { value: list, next: cursor + 1 }
    }
    if (marker === 100) { // d
        const dict: Record<string, unknown> = {}
        let cursor = offset + 1
        while (buffer[cursor] !== 101) { // e
            if (cursor >= buffer.length) {
                throw new Error('无效的种子文件')
            }
            const keyResult = decodeBencode(buffer, cursor)
            if (typeof keyResult.value !== 'string') {
                throw new Error('无效的种子文件')
            }
            const valueResult = decodeBencode(buffer, keyResult.next)
            dict[keyResult.value] = valueResult.value
            cursor = valueResult.next
        }
        return { value: dict, next: cursor + 1 }
    }
    if (marker >= 48 && marker <= 57) {
        const colon = buffer.indexOf(58, offset)
        if (colon < 0) {
            throw new Error('无效的种子文件')
        }
        const length = Number(buffer.subarray(offset, colon).toString('ascii'))
        if (!Number.isInteger(length) || length < 0) {
            throw new Error('无效的种子文件')
        }
        const start = colon + 1
        const end = start + length
        if (end > buffer.length) {
            throw new Error('无效的种子文件')
        }
        const raw = buffer.subarray(start, end)
        const utf8 = raw.toString('utf8')
        return { value: utf8, next: end }
    }
    throw new Error('无效的种子文件')
}

/** 解析 .torrent 二进制，计算 info 字典 SHA1 作为 infoHash */
export function parseTorrentBuffer(buffer: Buffer): ParsedTorrent {
    let cursor = 0
    const top = decodeBencode(buffer, cursor)
    // 直接重新解析顶层字典以定位 info 原始字节区间
    if (buffer[cursor] !== 100) {
        throw new Error('无效的种子文件')
    }
    cursor++
    let infoStart = -1
    let infoEnd = -1
    let infoValue: Record<string, unknown> | null = null
    while (buffer[cursor] !== 101) {
        const keyResult = decodeBencode(buffer, cursor)
        if (typeof keyResult.value !== 'string') {
            throw new Error('无效的种子文件')
        }
        const valueStart = keyResult.next
        const valueResult = decodeBencode(buffer, valueStart)
        if (keyResult.value === 'info') {
            infoStart = valueStart
            infoEnd = valueResult.next
            if (valueResult.value && typeof valueResult.value === 'object' && !Array.isArray(valueResult.value)) {
                infoValue = valueResult.value as Record<string, unknown>
            }
        }
        cursor = valueResult.next
    }
    if (infoStart < 0 || infoEnd <= infoStart || !infoValue) {
        throw new Error('无效的种子文件')
    }
    const hash = createHash('sha1').update(buffer.subarray(infoStart, infoEnd)).digest('hex')
    const topDict = top.value as Record<string, unknown>
    const rawName = (infoValue['name.utf-8'] ?? infoValue.name)
    const name = typeof rawName === 'string' ? rawName : ''
    let size = 0
    if (typeof infoValue.length === 'number') {
        size = infoValue.length
    } else if (Array.isArray(infoValue.files)) {
        for (const file of infoValue.files) {
            if (file && typeof file === 'object' && typeof (file as Record<string, unknown>).length === 'number') {
                size += (file as Record<string, unknown>).length as number
            }
        }
    }
    let tracker: string | undefined
    if (typeof topDict.announce === 'string') {
        tracker = topDict.announce
    } else {
        const announceList: unknown = topDict['announce-list']
        if (Array.isArray(announceList)) {
            const firstList: unknown = announceList[0]
            if (Array.isArray(firstList) && typeof firstList[0] === 'string') {
                tracker = firstList[0]
            }
        }
    }
    return { hash, name, size, tracker }
}

export function buildMagnetUri(parsed: ParsedTorrent): string {
    const params = [`xt=urn:btih:${parsed.hash}`]
    if (parsed.name) {
        params.push(`dn=${encodeURIComponent(parsed.name)}`)
    }
    if (parsed.size > 0) {
        params.push(`xl=${parsed.size}`)
    }
    if (parsed.tracker) {
        params.push(`tr=${encodeURIComponent(parsed.tracker)}`)
    }
    return `magnet:?${params.join('&')}`
}
