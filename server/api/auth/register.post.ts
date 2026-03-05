import { z } from 'zod'
import { defineEventHandler, setResponseStatus } from 'h3'
import { hash } from 'bcrypt'
import { UserRole, AccountProvider, type Account, type User } from '../../entities'
import { successResponse, errorResponse } from '../../utils/api-response'
import { validateRequest } from '../../utils/validate'
import { getDatabase } from '../../utils/database'
import { snowflake } from '../../utils/snowflake'

const registerSchema = z.object({
    email: z.string().regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, '请输入有效的邮箱地址'),
    password: z.string().min(8, '密码至少需要8个字符'),
    name: z.string().min(1).max(100).optional(),
})

export default defineEventHandler(async (event) => {
    const body = await validateRequest(event, registerSchema, 'body')

    try {
        const dataSource = await getDatabase()
        const userRepo = dataSource.getRepository<User>('User')
        const accountRepo = dataSource.getRepository<Account>('Account')

        const existingUser = await userRepo.findOne({ where: { email: body.email } })
        if (existingUser) {
            setResponseStatus(event, 400)
            return errorResponse(400, '该邮箱已被注册')
        }

        const userId = snowflake.generateId()
        const passwordHash = await hash(body.password, 10)

        const user = userRepo.create({
            id: userId,
            email: body.email,
            password_hash: passwordHash,
            name: body.name ?? null,
            role: UserRole.USER,
            is_active: true,
        })

        await userRepo.save(user)

        const account = accountRepo.create({
            id: snowflake.generateId(),
            user_id: userId,
            provider: AccountProvider.EMAIL,
            provider_id: body.email,
        })

        await accountRepo.save(account)

        setResponseStatus(event, 201)
        return successResponse({
            id: user.id,
            email: user.email,
            name: user.name,
            role: user.role,
        }, '注册成功')
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : '注册失败'
        setResponseStatus(event, 400)
        return errorResponse(400, message)
    }
})
