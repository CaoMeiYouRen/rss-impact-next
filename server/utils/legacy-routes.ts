import { LOCALE_REGISTRY } from '@/i18n/config/locale-registry'

/**
 * 旧版 UI 路由 → 新版路由（保留 locale 前缀与查询串）。
 */
export const LEGACY_ROUTE_MAP: Readonly<Record<string, string>> = {
    '/feed': '/feeds',
    '/category': '/categories',
    '/article': '/articles',
    '/hook': '/hooks',
    '/webhook-log': '/hook-logs',
    '/custom-query': '/custom-queries',
    '/proxy-config': '/proxy-configs',
    '/resource': '/resources',
    '/admin/user': '/admin/users',
}

const LOCALE_PREFIXES = LOCALE_REGISTRY
    .map((locale) => locale.routePrefix)
    .filter((prefix) => prefix.length > 0)

/** 解析旧版路径为 301 重定向目标；非旧版路径返回 null */
export function resolveLegacyRedirect(rawPath: string): string | null {
    const queryIndex = rawPath.indexOf('?')
    const rawPathname = queryIndex >= 0 ? rawPath.slice(0, queryIndex) : rawPath
    const query = queryIndex >= 0 ? rawPath.slice(queryIndex) : ''
    const pathname = rawPathname || '/'
    let localePrefix = ''
    let businessPath = pathname
    for (const prefix of LOCALE_PREFIXES) {
        if (pathname === prefix || pathname.startsWith(`${prefix}/`)) {
            localePrefix = prefix
            businessPath = pathname.slice(prefix.length) || '/'
            break
        }
    }
    const normalized = businessPath.replace(/\/+$/u, '') || '/'
    const target = LEGACY_ROUTE_MAP[normalized]
    if (!target) {
        return null
    }
    return `${localePrefix}${target}${query}`
}
