import { stripLocalePrefix } from '@/i18n/config/locale-registry'
import { resolveAuthSession } from '@/composables/use-auth'

/** 无需登录即可访问的页面（业务路径，不含 locale 前缀） */
const PUBLIC_PATHS = new Set(['/login', '/register', '/about'])

function normalizePathname(path: string): string {
    const pathname = stripLocalePrefix(path).replace(/\/+$/u, '')
    return pathname || '/'
}

/**
 * 全局鉴权路由守卫（SSR 与客户端导航共用）：
 * - 未登录访问受保护页面 → 当前语言对应的 `/login?redirect=<fullPath>`；
 * - 已登录访问 `/login`、`/register` → 首页；
 * - `/about` 保持公开；登录/注册页公开。
 */
export default defineNuxtRouteMiddleware(async (to) => {
    const localePath = useLocalePath()
    const pathname = normalizePathname(to.path)

    if (PUBLIC_PATHS.has(pathname)) {
        if (pathname === '/login' || pathname === '/register') {
            const session = await resolveAuthSession()
            if (session?.user) {
                return navigateTo(localePath('/'))
            }
        }
        return
    }

    const session = await resolveAuthSession()
    if (!session?.user) {
        return navigateTo({
            path: localePath('/login'),
            query: {
                redirect: to.fullPath,
            },
        })
    }
})
