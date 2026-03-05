import type { ComputedRef, Ref } from 'vue'

interface AuthUser {
    id: string
    email: string
    name: string | null
    role: string
}

interface AuthSession {
    token: string
    expires_at: string
}

interface AuthState {
    user: AuthUser | null
    session: AuthSession | null
}

interface AuthResponse {
    code: number
    message: string
    data: AuthState
    timestamp: string
}

interface RegisterRequest {
    email: string
    password: string
    name?: string
}

interface LoginRequest {
    email: string
    password: string
}

interface UseAuthReturn {
    session: Ref<AuthState | null>
    user: ComputedRef<AuthUser | null>
    isAuthenticated: ComputedRef<boolean>
    fetchSession: () => Promise<void>
    signIn: (email: string, password: string) => Promise<AuthResponse>
    signUp: (email: string, password: string, name?: string) => Promise<AuthResponse>
    signOut: () => Promise<void>
}

/**
 * 认证 Composable
 */
export function useAuth(): UseAuthReturn {
    const session: Ref<AuthState | null> = useState<AuthState | null>('auth-session', () => null)
    const user = computed(() => session.value?.user ?? null)
    const isAuthenticated = computed(() => !!user.value)

    /**
     * 获取当前会话
     */
    const fetchSession = async () => {
        try {
            const result = await $fetch<AuthResponse>('/api/auth/session')
            session.value = result.data
        } catch {
            session.value = null
        }
    }

    /**
     * 登录
     */
    const signIn = async (email: string, password: string) => {
        const result = await $fetch<AuthResponse>('/api/auth/login', {
            method: 'POST',
            body: { email, password } as LoginRequest,
        })
        if (result.data?.user) {
            session.value = result.data
        }
        return result
    }

    /**
     * 注册
     */
    const signUp = async (email: string, password: string, name?: string) => {
        const body: RegisterRequest = { email, password }
        if (name) {
            body.name = name
        }
        const result = await $fetch<AuthResponse>('/api/auth/register', {
            method: 'POST',
            body,
        })
        if (result.data?.user) {
            session.value = result.data
        }
        return result
    }

    /**
     * 登出
     */
    const signOut = async () => {
        await $fetch('/api/auth/logout', { method: 'POST' })
        session.value = null
    }

    return {
        session,
        user,
        isAuthenticated,
        fetchSession,
        signIn,
        signUp,
        signOut,
    }
}
