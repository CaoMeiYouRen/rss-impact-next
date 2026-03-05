import { defineEventHandler, getCookie, deleteCookie } from 'h3'
import { successResponse } from '../../utils/api-response'
import { getDatabase } from '../../utils/database'

export default defineEventHandler(async (event) => {
    try {
        const token = getCookie(event, 'rss_impact_session_token')

        if (token) {
            const dataSource = await getDatabase()
            const sessionRepo = dataSource.getRepository('Session')
            await sessionRepo.delete({ token })
        }

        deleteCookie(event, 'rss_impact_session_token', { path: '/' })

        return successResponse(null, '登出成功')
    } catch {
        return successResponse(null, '登出成功')
    }
})
