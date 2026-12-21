import { computed } from 'vue'
import { authClient } from '@/lib/auth-client'
import { normalizeAuthError, type AuthErrorInfo } from '@/lib/auth-errors'
import { isAdminRole } from '@/utils/shared/roles'

export interface AuthUser {
    id: string
    email: string
    name?: string | null
    role?: string | null
    emailVerified?: boolean
    image?: string | null
}

export interface AuthSessionData {
    session: {
        id: string
        expiresAt?: string | Date
        userId?: string
        [key: string]: unknown
    }
    user: AuthUser
}

export interface AuthActionResult {
    data: unknown
    error: AuthErrorInfo | null
}

const AUTH_SESSION_KEY = 'auth-session'

/**
 * 读取当前会话（SSR 与客户端共用同一 payload）。
 *
 * 注意：`useFetch` 的 key 固定，SSR 中间件与页面/页头会复用同一请求结果；
 * 登录、注册、退出后需调用返回的 `refresh()` 刷新会话。
 */
function useAuthSessionFetch() {
    return useFetch<AuthSessionData | null>('/api/auth/get-session', {
        key: AUTH_SESSION_KEY,
        // 仅在服务端转发请求 cookie；客户端由浏览器自动携带
        headers: import.meta.server ? useRequestHeaders(['cookie', 'x-rss-impact-client-ip']) : undefined,
        default: () => null,
    })
}

/** 供路由中间件等待使用的 SSR 会话解析 */
export async function resolveAuthSession(): Promise<AuthSessionData | null> {
    const { data } = await useAuthSessionFetch()
    return data.value ?? null
}

const createUseAuth = () => {
    const { data: session, pending, error, refresh } = useAuthSessionFetch()

    const user = computed(() => session.value?.user ?? null)
    const isAuthenticated = computed(() => Boolean(session.value?.session && session.value?.user))
    const isAdmin = computed(() => isAdminRole(user.value?.role))

    const signIn = async (email: string, password: string): Promise<AuthActionResult> => {
        try {
            const result = await authClient.signIn.email({ email, password })
            if (result.error) {
                return { data: null, error: normalizeAuthError(result.error) }
            }
            await refresh()
            return { data: result.data ?? true, error: null }
        } catch (caught) {
            return { data: null, error: normalizeAuthError(caught) }
        }
    }

    const signUp = async (email: string, password: string, name?: string): Promise<AuthActionResult> => {
        try {
            const trimmedName = name?.trim()
            const fallbackName = email.split('@')[0] ?? 'User'
            const result = await authClient.signUp.email({
                email,
                password,
                name: trimmedName?.length ? trimmedName : fallbackName,
            })
            if (result.error) {
                return { data: null, error: normalizeAuthError(result.error) }
            }
            await refresh()
            return { data: result.data ?? true, error: null }
        } catch (caught) {
            return { data: null, error: normalizeAuthError(caught) }
        }
    }

    const signOut = async (): Promise<AuthActionResult> => {
        try {
            const result = await authClient.signOut()
            await refresh()
            if (result?.error) {
                return { data: null, error: normalizeAuthError(result.error) }
            }
            return { data: true, error: null }
        } catch (caught) {
            return { data: null, error: normalizeAuthError(caught) }
        }
    }

    return {
        session,
        user,
        pending,
        error,
        isAuthenticated,
        isAdmin,
        signIn,
        signUp,
        signOut,
        refresh,
    }
}

export const useAuth = (): ReturnType<typeof createUseAuth> => createUseAuth()
