import { authClient } from '~/utils/auth-client'

const createUseAuth = () => {
    const session = authClient.useSession()

    const user = computed(() => session.value.data?.user ?? null)
    const isAuthenticated = computed(() => !!session.value.data?.session)

    const signIn = async (email: string, password: string) => {
        return await authClient.signIn.email({
            email,
            password,
        })
    }

    const signUp = async (email: string, password: string, name?: string) => {
        return await authClient.signUp.email({
            email,
            password,
            name: name ?? '',
        })
    }

    const signOut = async () => {
        await authClient.signOut()
    }

    return {
        session,
        user,
        isAuthenticated,
        signIn,
        signUp,
        signOut,
    }
}

export const useAuth = (): ReturnType<typeof createUseAuth> => createUseAuth()
