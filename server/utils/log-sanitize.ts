import { summarizeUrlForLog } from './url-mask'

function toSafeText(value: unknown): string {
    if (value instanceof Error) {
        return value.message
    }
    if (typeof value === 'string') {
        return value
    }
    if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') {
        return String(value)
    }
    return ''
}

function stripControlChars(input: string): string {
    let result = ''
    for (let index = 0; index < input.length; index++) {
        const code = input.charCodeAt(index)
        result += code < 0x20 || code === 0x7f ? ' ' : input[index]
    }
    return result
}

/** 清洗日志/错误文本：移除控制字符、脱敏 URL 查询与凭据、限制长度 */
export function sanitizeLogText(value: unknown, maxLength = 500): string {
    const raw = toSafeText(value)
    const withoutControl = stripControlChars(raw)
    const withoutUrlDetails = withoutControl.replace(/https?:\/\/[^\s"'<>]+/g, (match) => {
        const trimmed = match.replace(/[),.;]+$/, '')
        return summarizeUrlForLog(trimmed)
    })
    const withoutIp = withoutUrlDetails
        .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, '[ip]')
        .replace(/\b(?:[0-9a-f]{1,4}:){2,7}[0-9a-f]{0,4}\b/gi, '[ip]')
    return withoutIp.replace(/\s+/g, ' ').trim().slice(0, maxLength)
}
