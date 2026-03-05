import { type H3Event } from 'h3'
import { UserRole } from '../entities'
import { auth } from '../auth'
import { Errors } from './errors'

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

        return {
            user: {
                id: session.user.id,
                email: session.user.email,
                name: session.user.name,
                role: session.user.role as UserRole,
            },
            session: session.session as any,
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
