import { isAdminRole } from '@/utils/shared/roles'
import { resolveAuthSession } from '@/composables/use-auth'

/**
 * 管理端路由守卫（页面通过 definePageMeta({ middleware: ['admin'] }) 启用）：
 * - 未登录 → 当前语言登录页并保留 redirect；
 * - 非 admin → 跳转首页（API 层仍由 requireAdmin 返回 403）。
 */
export default defineNuxtRouteMiddleware(async (to) => {
    const localePath = useLocalePath()
    const session = await resolveAuthSession()
    if (!session?.user) {
        return navigateTo({
            path: localePath('/login'),
            query: { redirect: to.fullPath },
        })
    }
    if (!isAdminRole(session.user.role)) {
        return navigateTo(localePath('/'))
    }
})
