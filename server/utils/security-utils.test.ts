import { describe, expect, it } from 'vitest'
import { maskUrlCredentials, summarizeUrlForLog } from './url-mask'
import { sanitizeLogText } from './log-sanitize'

describe('URL 脱敏与日志清洗', () => {
    it('脱敏 URL 密码并移除日志 URL 的 query/fragment', () => {
        const masked = maskUrlCredentials('http://user:secret@example.com:8080/path?token=abc')
        expect(masked).toContain('[redacted]@example.com:8080/path')
        expect(masked).not.toContain('user')
        expect(masked).not.toContain('secret')
        expect(masked).not.toContain('token=abc')
        expect(maskUrlCredentials('https://example.com/feed')).toBe('https://example.com/feed')

        expect(summarizeUrlForLog('https://user:pass@example.com/feed.xml?token=secret#x')).toBe('https://example.com/feed.xml')
    })

    it('日志文本移除控制字符与 URL 凭据/查询参数', () => {
        const cleaned = sanitizeLogText('拉取 http://user:pass@example.com/feed?token=secret 失败\r\n第二行', 200)
        expect(cleaned).not.toContain('pass')
        expect(cleaned).not.toContain('token=secret')
        expect(cleaned).not.toContain('\n')
        expect(cleaned).toContain('http://example.com/feed')
        expect(sanitizeLogText(new Error(`boom ${'x'.repeat(100)}`), 10)).toHaveLength(10)
    })
})
