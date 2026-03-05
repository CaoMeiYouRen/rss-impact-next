import { type H3Event, getCookie } from 'h3'
import { UserRole, type Session } from '../entities'
import { getDatabase } from './database'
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
        token: string
        expires_at: string
    }
}

/**
 * 获取服务端会话
 */
export async function getServerSession(event: H3Event): Promise<ServerSession | null> {
    try {
        const token = getCookie(event, 'rss_impact_session_token')

        if (!token) {
            return null
        }

        const dataSource = await getDatabase()
        const sessionRepo = dataSource.getRepository<Session>('Session')

        const session = await sessionRepo.findOne({
            where: { token },
            relations: ['user'],
        })

        if (!session?.user || new Date(session.expires_at) < new Date()) {
            return null
        }

        return {
            user: {
                id: session.user.id,
                email: session.user.email,
                name: session.user.name,
                role: session.user.role,
            },
            session: {
                token: session.token,
                expires_at: session.expires_at.toISOString(),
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
