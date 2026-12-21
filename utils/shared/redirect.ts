/**
 * 登录后回跳地址的安全校验：
 * - 只接受站内绝对路径（以 `/` 开头且不以 `//` 开头）；
 * - 拒绝反斜杠（含 URL 编码 `%5c`）与控制字符，避免被浏览器规范化为跨站地址；
 * - 使用 `URL` 解析并校验 origin，非法输入回退到调用方提供的 fallback（当前语言首页）。
 */
export function resolveSafeRedirect(input: unknown, fallback = '/'): string {
    if (typeof input !== 'string') {
        return fallback
    }
    const value = input.trim()
    if (!value || !value.startsWith('/') || value.startsWith('//')) {
        return fallback
    }
    const hasUnsafeChar = [...value].some((char) => {
        const code = char.charCodeAt(0)
        return char === '\\' || code < 0x20 || code === 0x7f
    })
    if (hasUnsafeChar || /%5c/iu.test(value)) {
        return fallback
    }
    try {
        const parsed = new URL(value, 'http://localhost')
        if (parsed.origin !== 'http://localhost') {
            return fallback
        }
        const normalized = `${parsed.pathname}${parsed.search}${parsed.hash}`
        return normalized.startsWith('/') ? normalized : fallback
    } catch {
        return fallback
    }
}
