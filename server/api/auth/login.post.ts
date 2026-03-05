import { randomBytes } from 'crypto'
import { z } from 'zod'
import { defineEventHandler, setResponseStatus, setCookie } from 'h3'
import { compare } from 'bcrypt'
import type { Session, User } from '../../entities'
import { successResponse, errorResponse } from '../../utils/api-response'
import { validateRequest } from '../../utils/validate'
import { getDatabase } from '../../utils/database'
import { snowflake } from '../../utils/snowflake'

const loginSchema = z.object({
    email: z.string().regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, '请输入有效的邮箱地址'),
    password: z.string().min(1, '请输入密码'),
})

export default defineEventHandler(async (event) => {
    const body = await validateRequest(event, loginSchema, 'body')

    try {
        const dataSource = await getDatabase()
        const userRepo = dataSource.getRepository<User>('User')
        const sessionRepo = dataSource.getRepository<Session>('Session')

        const user = await userRepo.findOne({ where: { email: body.email } })
        if (!user?.password_hash) {
            setResponseStatus(event, 401)
            return errorResponse(401, '邮箱或密码错误')
        }

        const isValid = await compare(body.password, user.password_hash)
        if (!isValid) {
            setResponseStatus(event, 401)
            return errorResponse(401, '邮箱或密码错误')
        }

        const token = randomBytes(32).toString('hex')
        const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)

        const session = sessionRepo.create({
            id: snowflake.generateId(),
            user_id: user.id,
            token,
            expires_at: expiresAt,
        })

        await sessionRepo.save(session)

        setCookie(event, 'rss_impact_session_token', token, {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'lax',
            maxAge: 7 * 24 * 60 * 60,
            path: '/',
        })

        return successResponse({
            user: {
                id: user.id,
                email: user.email,
                name: user.name,
                role: user.role,
            },
            session: {
                token,
                expires_at: expiresAt.toISOString(),
            },
        }, '登录成功')
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : '登录失败'
        setResponseStatus(event, 401)
        return errorResponse(401, message)
    }
})
