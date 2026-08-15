import { createAuthClient } from 'better-auth/vue'

export const authClient = createAuthClient({
    // baseURL 为可选，默认会根据当前域名推断，在 Nuxt 中通常不需要显式设置
})

export const {
    signIn,
    signOut,
    signUp,
    useSession,
} = authClient
