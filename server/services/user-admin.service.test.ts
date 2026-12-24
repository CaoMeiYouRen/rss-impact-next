import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DataSource } from 'typeorm'
import { verifyPassword } from 'better-auth/crypto'
import { UserAdminService } from './user-admin.service'
import { SnakeCaseNamingStrategy } from '@/server/database/naming-strategy'
import { Account } from '@/server/entities/account.entity'
import { Session } from '@/server/entities/session.entity'
import { User, UserRole } from '@/server/entities/user.entity'
import { logger } from '@/server/utils/logger'

const ENTITIES = [User, Session, Account]

describe('UserAdminService', () => {
    let ds: DataSource
    let service: UserAdminService

    beforeEach(async () => {
        ds = new DataSource({
            type: 'better-sqlite3',
            database: ':memory:',
            namingStrategy: new SnakeCaseNamingStrategy(),
            synchronize: true,
            entities: ENTITIES,
        })
        await ds.initialize()
        service = new UserAdminService(ds)
    })

    afterEach(async () => {
        await ds?.destroy()
    })

    it('创建用户：邮箱归一化、密码哈希、credential Account 且响应脱敏', async () => {
        const created = await service.create({
            email: '  Admin@Example.COM ',
            name: '管理员',
            role: UserRole.ADMIN,
            password: 'password123',
        }, 'actor-1')
        expect(created.email).toBe('admin@example.com')
        expect(created.role).toBe(UserRole.ADMIN)
        expect(created).not.toHaveProperty('password')
        expect(JSON.stringify(created)).not.toContain('password123')

        const account = await ds.getRepository(Account).findOne({ where: { userId: created.id, providerId: 'credential' } })
        expect(account?.password).toBeTruthy()
        expect(account?.password).not.toBe('password123')
        expect(await verifyPassword({ hash: account!.password!, password: 'password123' })).toBe(true)

        await expect(service.create({
            email: 'ADMIN@example.com',
            name: '重复',
            role: UserRole.USER,
            password: 'password123',
        }, 'actor-1')).rejects.toThrow('邮箱已存在')
    })

    it('SQLite 混合时间格式（Better-Auth ISO 与 TypeORM）下按真实创建时间倒序', async () => {
        const older = await service.create({ email: 'older@example.com', name: 'Older', role: UserRole.USER, password: 'password123' }, 'actor-1')
        const newer = await service.create({ email: 'newer@example.com', name: 'Newer', role: UserRole.USER, password: 'password123' }, 'actor-1')
        // 旧用户使用 Better-Auth 的 ISO 格式且时间早于新用户（同一自然日内）
        const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString()
        await ds.query('UPDATE "user" SET created_at = ? WHERE id = ?', [oneHourAgo, older.id])
        const list = await service.list({ page: 1, limit: 10 })
        expect(list.items[0]?.id).toBe(newer.id)
        expect(list.items.findIndex((item) => item.id === older.id)).toBeGreaterThan(0)
    })

    it('列表搜索/角色过滤与详情脱敏', async () => {
        const admin = await service.create({ email: 'admin@example.com', name: 'Admin One', role: UserRole.ADMIN, password: 'password123' }, 'actor-1')
        await service.create({ email: 'alice@example.com', name: 'Alice', role: UserRole.USER, password: 'password123' }, 'actor-1')
        await service.create({ email: 'bob@example.com', name: 'Bob', role: UserRole.USER, password: 'password123' }, 'actor-1')

        const all = await service.list({ page: 1, limit: 2 })
        expect(all.total).toBe(3)
        expect(all.totalPages).toBe(2)
        expect(all.items).toHaveLength(2)
        expect(all.items.every((item) => !('password' in item))).toBe(true)

        const byKeyword = await service.list({ page: 1, limit: 20, keyword: 'alice' })
        expect(byKeyword.total).toBe(1)
        expect(byKeyword.items[0]?.email).toBe('alice@example.com')

        const byRole = await service.list({ page: 1, limit: 20, role: UserRole.ADMIN })
        expect(byRole.total).toBe(1)
        expect(byRole.items[0]?.id).toBe(admin.id)

        const detail = await service.getDetail(admin.id)
        expect(detail).not.toHaveProperty('password')
        await expect(service.getDetail('missing')).rejects.toThrow('用户不存在')
    })

    it('更新名称/角色/密码：重置密码吊销其他会话并保留当前会话', async () => {
        const admin = await service.create({ email: 'admin@example.com', name: 'Admin', role: UserRole.ADMIN, password: 'password123' }, 'actor-1')
        const target = await service.create({ email: 'target@example.com', name: 'Target', role: UserRole.USER, password: 'password123' }, 'actor-1')
        const sessionRepo = ds.getRepository(Session)
        const keep = await sessionRepo.save(sessionRepo.create({ userId: target.id, token: 'token-keep', expiresAt: new Date(Date.now() + 60_000) }))
        const revoke = await sessionRepo.save(sessionRepo.create({ userId: target.id, token: 'token-revoke', expiresAt: new Date(Date.now() + 60_000) }))

        const updated = await service.update(target.id, { name: 'Target Renamed', role: UserRole.ADMIN }, { actorId: admin.id })
        expect(updated.name).toBe('Target Renamed')
        expect(updated.role).toBe(UserRole.ADMIN)

        const withPassword = await service.update(target.id, { password: 'newpassword123' }, { actorId: target.id, keepSessionId: keep.id })
        expect(withPassword).not.toHaveProperty('password')
        const account = await ds.getRepository(Account).findOne({ where: { userId: target.id, providerId: 'credential' } })
        expect(await verifyPassword({ hash: account!.password!, password: 'newpassword123' })).toBe(true)
        expect(await sessionRepo.findOne({ where: { id: keep.id } })).not.toBeNull()
        expect(await sessionRepo.findOne({ where: { id: revoke.id } })).toBeNull()

        // 另一管理员重置目标密码时吊销其全部会话
        const another = await sessionRepo.save(sessionRepo.create({ userId: target.id, token: 'token-keep-2', expiresAt: new Date(Date.now() + 60_000) }))
        await service.update(target.id, { password: 'thirdpassword123' }, { actorId: admin.id })
        expect(await sessionRepo.findOne({ where: { id: another.id } })).toBeNull()
    })

    it('最后一个管理员不可被降级，存在其他管理员时可降级', async () => {
        const adminA = await service.create({ email: 'a@example.com', name: 'A', role: UserRole.ADMIN, password: 'password123' }, 'actor-1')
        await expect(service.update(adminA.id, { role: UserRole.USER }, { actorId: adminA.id })).rejects.toThrow('不能移除最后一个管理员')

        const adminB = await service.create({ email: 'b@example.com', name: 'B', role: UserRole.ADMIN, password: 'password123' }, 'actor-1')
        const demoted = await service.update(adminB.id, { role: UserRole.USER }, { actorId: adminA.id })
        expect(demoted.role).toBe(UserRole.USER)
        await expect(service.update(adminA.id, { role: UserRole.USER }, { actorId: adminA.id })).rejects.toThrow('不能移除最后一个管理员')
    })

    it('删除保护与清理：禁止自删/删除最后管理员，删除普通用户清理会话与账户', async () => {
        const admin = await service.create({ email: 'admin@example.com', name: 'Admin', role: UserRole.ADMIN, password: 'password123' }, 'actor-1')
        const target = await service.create({ email: 'target@example.com', name: 'Target', role: UserRole.USER, password: 'password123' }, 'actor-1')
        const sessionRepo = ds.getRepository(Session)
        await sessionRepo.save(sessionRepo.create({ userId: target.id, token: 'token-1', expiresAt: new Date(Date.now() + 60_000) }))

        await expect(service.delete(admin.id, admin.id)).rejects.toThrow('不能删除当前登录用户')
        await expect(service.delete(admin.id, target.id)).rejects.toThrow('不能删除最后一个管理员')

        await expect(service.delete(target.id, admin.id)).resolves.toEqual({ id: target.id })
        expect(await ds.getRepository(User).findOne({ where: { id: target.id } })).toBeNull()
        expect(await ds.getRepository(Account).find({ where: { userId: target.id } })).toHaveLength(0)
        expect(await sessionRepo.find({ where: { userId: target.id } })).toHaveLength(0)
        await expect(service.delete('missing', admin.id)).rejects.toThrow('用户不存在')

        // 存在两个管理员时可删除另一个管理员
        const adminB = await service.create({ email: 'b@example.com', name: 'B', role: UserRole.ADMIN, password: 'password123' }, 'actor-1')
        await expect(service.delete(adminB.id, admin.id)).resolves.toEqual({ id: adminB.id })
    })

    it('管理端用户写操作写入可归属审计日志且不记录密码/邮箱原文', async () => {
        const infoSpy = vi.spyOn(logger, 'info').mockImplementation(() => undefined)
        try {
            const admin = await service.create({ email: 'audit-admin@example.com', name: 'Audit Admin', role: UserRole.ADMIN, password: 'password123' }, 'actor-audit')
            const target = await service.create({ email: 'audit-target@example.com', name: 'Audit Target', role: UserRole.USER, password: 'password123' }, admin.id)
            await service.update(target.id, { role: UserRole.ADMIN, password: 'newpassword123' }, { actorId: admin.id })
            await service.delete(target.id, admin.id)
            const auditCalls = infoSpy.mock.calls.filter((call) => call[0] === '[admin-audit]')
            expect(auditCalls.map((call) => (call[1] as { action: string }).action)).toEqual([
                'user.create',
                'user.create',
                'user.update',
                'user.delete',
            ])
            const serialized = JSON.stringify(auditCalls)
            expect(serialized).toContain('actor-audit')
            expect(serialized).toContain(target.id)
            expect(serialized).not.toContain('password123')
            expect(serialized).not.toContain('newpassword123')
            expect(serialized).not.toContain('audit-target@example.com')
        } finally {
            infoSpy.mockRestore()
        }
    })
})
