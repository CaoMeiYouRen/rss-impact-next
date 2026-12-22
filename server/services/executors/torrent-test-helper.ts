/** 测试用 bencode 编码辅助函数 */
export function encodeBencode(value: unknown): Buffer {
    if (typeof value === 'number') {
        return Buffer.from(`i${value}e`)
    }
    if (typeof value === 'string') {
        const bytes = Buffer.from(value, 'utf8')
        return Buffer.concat([Buffer.from(`${bytes.length}:`), bytes])
    }
    if (Array.isArray(value)) {
        return Buffer.concat([Buffer.from('l'), ...value.map(encodeBencode), Buffer.from('e')])
    }
    if (value && typeof value === 'object') {
        const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b))
        return Buffer.concat([
            Buffer.from('d'),
            ...entries.flatMap(([key, item]) => [encodeBencode(key), encodeBencode(item)]),
            Buffer.from('e'),
        ])
    }
    throw new Error('unsupported bencode value')
}
