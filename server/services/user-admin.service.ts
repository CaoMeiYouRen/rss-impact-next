/**
 * 管理端用户服务（仅 admin 可调用）
 *
 * - 列表/详情响应脱敏：不返回 password 哈希、Account token 或 Session
 * - 创建/重置密码使用 Better-Auth 兼容的密码哈希并维护 credential Account
 * - 删除保护：禁止删除当前登录用户、禁止删除/降级最后一个管理员
 * - 删除用户时清理其 Session/Account；业务数据（订阅/Hook 等）按旧版语义保留，不自动级联删除
 */
import { hashPassword } from 'better-auth/crypto'
import type { DataSource } from 'typeorm'
import { getDataSource } from '@/server/database'
import { Account } from '@/server/entities/account.entity'
import { Session } from '@/server/entities/session.entity'
import { User, UserRole } from '@/server/entities/user.entity'
import { logAdminAudit } from '@/server/utils/admin-audit'
import { Errors } from '@/server/utils/errors'
import { withProcessLock } from '@/server/utils/process-lock'

export interface AdminUserItem {
    id: string
    email: string
    name: string | null
    role: UserRole
    emailVerified: boolean
    image: string | null
    createdAt: Date
    updatedAt: Date
}

export interface AdminUserListQuery {
    page: number
    limit: number
    keyword?: string
    role?: UserRole
}

export interface AdminUserCreateInput {
    email: string
    name: string
    role: UserRole
    password: string
}

export interface AdminUserUpdateInput {
    name?: string
    role?: UserRole
    password?: string
}

export interface AdminUserUpdateOptions {
    actorId: string
    keepSessionId?: string
}

const USER_ADMIN_LOCK_KEY = 'admin:users'

const CREDENTIAL_PROVIDER_ID = 'credential'

export function serializeAdminUser(user: User): AdminUserItem {
    return {
        id: user.id,
        email: user.email,
        name: user.name ?? null,
        role: user.role ?? UserRole.USER,
        emailVerified: Boolean(user.emailVerified),
        image: user.image ?? null,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
    }
}

export class UserAdminService {
    constructor(private readonly dataSource?: DataSource) {}

    private async getSource(): Promise<DataSource> {
        return this.dataSource ?? getDataSource()
    }

    async list(query: AdminUserListQuery): Promise<{
        items: AdminUserItem[]
        total: number
        page: number
        limit: number
        totalPages: number
    }> {
        const dataSource = await this.getSource()
        const queryBuilder = dataSource.getRepository(User).createQueryBuilder('user')
        if (query.role) {
            queryBuilder.andWhere('user.role = :role', { role: query.role })
        }
        if (query.keyword) {
            queryBuilder.andWhere('(LOWER(user.email) LIKE :keyword OR LOWER(user.name) LIKE :keyword)', {
                keyword: `%${query.keyword.toLowerCase()}%`,
            })
        }
        // SQLite 下 Better-Auth（ISO 字符串）与 TypeORM（YYYY-MM-DD HH:mm:ss）写入格式不同，按归一化时间排序
        const driverType = String(dataSource.options.type)
        const orderExpression = driverType.includes('sqlite')
            ? 'datetime(user.created_at)'
            : 'user.createdAt'
        queryBuilder
            .orderBy(orderExpression, 'DESC')
            .skip((query.page - 1) * query.limit)
            .take(query.limit)
        const [users, total] = await queryBuilder.getManyAndCount()
        return {
            items: users.map(serializeAdminUser),
            total,
            page: query.page,
            limit: query.limit,
            totalPages: Math.ceil(total / query.limit),
        }
    }

    async getDetail(id: string): Promise<AdminUserItem> {
        const dataSource = await this.getSource()
        const user = await dataSource.getRepository(User).findOne({ where: { id } })
        if (!user) {
            throw Errors.notFound('用户')
        }
        return serializeAdminUser(user)
    }

    async create(input: AdminUserCreateInput, actorId: string): Promise<AdminUserItem> {
        return withProcessLock(USER_ADMIN_LOCK_KEY, async () => {
            const dataSource = await this.getSource()
            const userRepository = dataSource.getRepository(User)
            const email = input.email.trim().toLowerCase()
            const existing = await userRepository.findOne({ where: { email } })
            if (existing) {
                throw Errors.conflict('邮箱')
            }
            const passwordHash = await hashPassword(input.password)
            let created: AdminUserItem
            try {
                created = await dataSource.transaction(async (manager) => {
                    const user = manager.create(User, {
                        email,
                        name: input.name.trim(),
                        role: input.role,
                        emailVerified: false,
                    })
                    await manager.save(user)
                    const account = manager.create(Account, {
                        userId: user.id,
                        accountId: user.id,
                        providerId: CREDENTIAL_PROVIDER_ID,
                        password: passwordHash,
                    })
                    await manager.save(account)
                    return serializeAdminUser(user)
                })
            } catch (error: unknown) {
                const message = error instanceof Error ? error.message : String(error)
                if (/unique|duplicate/iu.test(message)) {
                    throw Errors.conflict('邮箱')
                }
                throw error
            }
            logAdminAudit({
                action: 'user.create',
                actorId,
                targetId: created.id,
                details: { role: created.role },
            })
            return created
        })
    }

    async update(id: string, input: AdminUserUpdateInput, options: AdminUserUpdateOptions): Promise<AdminUserItem> {
        return withProcessLock(USER_ADMIN_LOCK_KEY, async () => {
            const dataSource = await this.getSource()
            const userRepository = dataSource.getRepository(User)
            const user = await userRepository.findOne({ where: { id } })
            if (!user) {
                throw Errors.notFound('用户')
            }
            const roleBefore = user.role ?? UserRole.USER
            const nextRole = input.role ?? user.role
            if (roleBefore === UserRole.ADMIN && nextRole !== UserRole.ADMIN) {
                const adminCount = await userRepository.count({ where: { role: UserRole.ADMIN } })
                if (adminCount <= 1) {
                    throw Errors.badRequest('不能移除最后一个管理员')
                }
            }
            const nameChanged = input.name !== undefined && input.name.trim() !== (user.name ?? '')
            if (input.name !== undefined) {
                user.name = input.name.trim()
            }
            user.role = nextRole
            const passwordHash = input.password ? await hashPassword(input.password) : null
            let sessionsRevoked = false
            await dataSource.transaction(async (manager) => {
                await manager.save(user)
                if (!passwordHash) {
                    return
                }
                const accountRepository = manager.getRepository(Account)
                const account = await accountRepository.findOne({
                    where: { userId: id, providerId: CREDENTIAL_PROVIDER_ID },
                })
                if (account) {
                    account.password = passwordHash
                    await accountRepository.save(account)
                } else {
                    await accountRepository.save(accountRepository.create({
                        userId: id,
                        accountId: id,
                        providerId: CREDENTIAL_PROVIDER_ID,
                        password: passwordHash,
                    }))
                }
                const sessionRepository = manager.getRepository(Session)
                if (options.keepSessionId) {
                    const sessions = await sessionRepository.find({ where: { userId: id } })
                    const otherSessionIds = sessions
                        .filter((session) => session.id !== options.keepSessionId)
                        .map((session) => session.id)
                    if (otherSessionIds.length > 0) {
                        await sessionRepository.delete(otherSessionIds)
                        sessionsRevoked = true
                    }
                } else {
                    await sessionRepository.delete({ userId: id })
                    sessionsRevoked = true
                }
            })
            const updated = serializeAdminUser(user)
            logAdminAudit({
                action: 'user.update',
                actorId: options.actorId,
                targetId: id,
                details: {
                    roleBefore,
                    roleAfter: updated.role,
                    nameChanged,
                    passwordReset: Boolean(passwordHash),
                    sessionsRevoked,
                },
            })
            return updated
        })
    }

    async delete(id: string, actorId: string): Promise<{ id: string }> {
        if (id === actorId) {
            throw Errors.badRequest('不能删除当前登录用户')
        }
        return withProcessLock(USER_ADMIN_LOCK_KEY, async () => {
            const dataSource = await this.getSource()
            const userRepository = dataSource.getRepository(User)
            const user = await userRepository.findOne({ where: { id } })
            if (!user) {
                throw Errors.notFound('用户')
            }
            if (user.role === UserRole.ADMIN) {
                const adminCount = await userRepository.count({ where: { role: UserRole.ADMIN } })
                if (adminCount <= 1) {
                    throw Errors.badRequest('不能删除最后一个管理员')
                }
            }
            await dataSource.transaction(async (manager) => {
                await manager.delete(Session, { userId: id })
                await manager.delete(Account, { userId: id })
                await manager.delete(User, { id })
            })
            logAdminAudit({
                action: 'user.delete',
                actorId,
                targetId: id,
                details: { targetRole: user.role ?? UserRole.USER },
            })
            return { id }
        })
    }
}
