import { type H3Event } from 'h3'
import { Errors } from './errors'
import { UserRole } from '@/server/entities/user.entity'
import { auth } from '@/lib/auth'

interface ServerSessionUser {
    id: string
    email: string
    name: string | null
    role: UserRole
}

interface ServerSession {
    user: ServerSessionUser
    session: {
        id: string
        token: string
        expiresAt: Date
        userId: string
        userAgent?: string | null
        ipAddress?: string | null
        createdAt: Date
        updatedAt: Date
    }
}

/**
 * 获取服务端会话
 */
export async function getServerSession(event: H3Event): Promise<ServerSession | null> {
    try {
        const session = await auth.api.getSession({
            headers: event.headers,
        })

        if (!session) {
            return null
        }

        const currentSession = session.session

        return {
            user: {
                id: session.user.id,
                email: session.user.email,
                name: session.user.name,
                role: (session.user as { role?: UserRole }).role ?? UserRole.USER,
            },
            session: {
                id: currentSession.id,
                token: currentSession.token,
                expiresAt: new Date(currentSession.expiresAt),
                userId: currentSession.userId,
                userAgent: currentSession.userAgent ?? null,
                ipAddress: currentSession.ipAddress ?? null,
                createdAt: new Date(currentSession.createdAt),
                updatedAt: new Date(currentSession.updatedAt),
            },
        }
    } catch {
        return null
    }
}

/**
 * 要求用户认证
 * @throws AppError 如果用户未认证
 */
export async function requireAuth(event: H3Event): Promise<ServerSessionUser> {
    const session = await getServerSession(event)

    if (!session?.user) {
        throw Errors.unauthorized
    }

    return session.user
}

/**
 * 要求管理员权限
 * @throws AppError 如果用户不是管理员
 */
export async function requireAdmin(event: H3Event): Promise<ServerSessionUser> {
    const user = await requireAuth(event)

    if (user.role !== UserRole.ADMIN) {
        throw Errors.forbidden
    }

    return user
}
