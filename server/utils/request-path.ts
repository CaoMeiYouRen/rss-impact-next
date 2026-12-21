/** 解码并移除 query 的请求路径，用于限流/请求体/Origin 分类（避免编码路径绕过） */
export function getNormalizedPathname(rawPath: string): string {
    const path = rawPath.split('?')[0] ?? '/'
    try {
        return decodeURIComponent(path)
    } catch {
        return path
    }
}
