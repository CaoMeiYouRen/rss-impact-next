import { EntitySchema } from 'typeorm'
import type { User } from './user.entity'

/**
 * 会话实体接口
 * 存储用户登录会话信息
 */
export interface Session {
    id: string
    expiresAt: Date
    token: string
    createdAt: Date
    updatedAt: Date
    ipAddress?: string | null
    userAgent?: string | null
    userId: string
    user?: User
}

/**
 * 会话实体 Schema
 * 使用 EntitySchema API 定义，避免装饰器在 ESM/Nitro 环境中的循环依赖问题
 */
export const SessionSchema = new EntitySchema<Session>({
    name: 'Session',
    tableName: 'session',
    columns: {
        id: {
            type: 'varchar',
            length: '255',
            primary: true,
        },
        expiresAt: {
            type: 'datetime',
            name: 'expires_at',
        },
        token: {
            type: 'varchar',
            length: '255',
            unique: true,
        },
        createdAt: {
            type: 'datetime',
            name: 'created_at',
            createDate: true,
        },
        updatedAt: {
            type: 'datetime',
            name: 'updated_at',
            updateDate: true,
        },
        ipAddress: {
            type: 'varchar',
            length: '255',
            name: 'ip_address',
            nullable: true,
        },
        userAgent: {
            type: 'text',
            name: 'user_agent',
            nullable: true,
        },
        userId: {
            type: 'varchar',
            length: '255',
            name: 'user_id',
        },
    },
    indices: [
        { columns: ['userId'] },
        { columns: ['expiresAt'] },
    ],
    relations: {
        user: {
            type: 'many-to-one',
            target: 'User',
            inverseSide: 'sessions',
            joinColumn: { name: 'userId' },
            onDelete: 'CASCADE',
        },
    },
})
