import { defineEventHandler, getCookie } from 'h3'
import type { Session } from '../../entities'
import { successResponse } from '../../utils/api-response'
import { getDatabase } from '../../utils/database'

export default defineEventHandler(async (event) => {
    try {
        const token = getCookie(event, 'rss_impact_session_token')

        if (!token) {
            return successResponse({ user: null, session: null }, '未登录')
        }

        const dataSource = await getDatabase()
        const sessionRepo = dataSource.getRepository<Session>('Session')

        const session = await sessionRepo.findOne({
            where: { token },
            relations: ['user'],
        })

        if (!session?.user || new Date(session.expires_at) < new Date()) {
            return successResponse({ user: null, session: null }, '未登录')
        }

        return successResponse({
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
        }, '获取会话成功')
    } catch {
        return successResponse({ user: null, session: null }, '未登录')
    }
})
