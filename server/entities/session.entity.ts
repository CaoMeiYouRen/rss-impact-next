import { EntitySchema } from 'typeorm'
import type { User } from './user.entity'

/**
 * 会话实体接口
 * 存储用户登录会话信息
 */
export interface Session {
    id: string
    user_id: string
    token: string
    metadata: Record<string, unknown> | null
    expires_at: Date
    created_at: Date
    user?: User
}

/**
 * 会话实体 Schema
 * 使用 EntitySchema API 定义，避免装饰器在 ESM/Nitro 环境中的循环依赖问题
 */
export const SessionSchema = new EntitySchema<Session>({
    name: 'Session',
    tableName: 'sessions',
    columns: {
        id: {
            type: 'varchar',
            length: '32',
            primary: true,
        },
        user_id: {
            type: 'varchar',
            length: '32',
        },
        token: {
            type: 'varchar',
            length: '255',
            unique: true,
        },
        metadata: {
            type: 'json',
            nullable: true,
        },
        expires_at: {
            type: 'datetime',
        },
        created_at: {
            type: 'datetime',
            createDate: true,
        },
    },
    indices: [
        { columns: ['user_id'] },
        { columns: ['expires_at'] },
    ],
    relations: {
        user: {
            type: 'many-to-one',
            target: 'User',
            inverseSide: 'sessions',
            joinColumn: { name: 'user_id' },
            onDelete: 'CASCADE',
        },
    },
})
