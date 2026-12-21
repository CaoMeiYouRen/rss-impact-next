/**
 * URL 凭据脱敏工具（用于 API 输出/日志，避免代理密码、token 等敏感值泄露）
 */
export function maskUrlCredentials(raw: string): string {
    try {
        const url = new URL(raw)
        const hasUserinfo = Boolean(url.username || url.password)
        const hasSearch = Boolean(url.search)
        if (!hasUserinfo && !hasSearch) {
            return raw
        }
        let result = url.toString()
        if (hasUserinfo) {
            result = result.replace(/\/\/[^@/]+@/, '//[redacted]@')
        }
        if (hasSearch) {
            result = result.replace(/\?[^#]*/, '?***')
        }
        return result
    } catch {
        return raw.replace(/\/\/[^@/]*@/, '//[redacted]@')
    }
}

/** 日志中的 URL 摘要：仅保留协议、主机与路径，丢弃 userinfo 与 query/fragment */
export function summarizeUrlForLog(raw: string): string {
    try {
        const url = new URL(raw)
        return `${url.protocol}//${url.host}${url.pathname}`
    } catch {
        return '[invalid-url]'
    }
}
