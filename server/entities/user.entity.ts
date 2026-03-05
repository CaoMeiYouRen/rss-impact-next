import { EntitySchema } from 'typeorm'
import type { Account } from './account.entity'
import type { Session } from './session.entity'

/**
 * 用户角色枚举
 */
export enum UserRole {
    ADMIN = 'admin',
    USER = 'user',
}

/**
 * 用户实体接口
 * 存储系统用户信息
 */
export interface User {
    id: string
    email: string
    password_hash: string
    name: string | null
    role: UserRole
    is_active: boolean
    created_at: Date
    updated_at: Date
    sessions?: Session[]
    accounts?: Account[]
}

/**
 * 用户实体 Schema
 * 使用 EntitySchema API 定义，避免装饰器在 ESM/Nitro 环境中的循环依赖问题
 */
export const UserSchema = new EntitySchema<User>({
    name: 'User',
    tableName: 'users',
    columns: {
        id: {
            type: 'varchar',
            length: '32',
            primary: true,
        },
        email: {
            type: 'varchar',
            length: '255',
            unique: true,
        },
        password_hash: {
            type: 'varchar',
            length: '255',
        },
        name: {
            type: 'varchar',
            length: '100',
            nullable: true,
        },
        role: {
            type: 'varchar',
            length: '20',
            default: UserRole.USER,
        },
        is_active: {
            type: 'boolean',
            default: true,
        },
        created_at: {
            type: 'datetime',
            createDate: true,
        },
        updated_at: {
            type: 'datetime',
            updateDate: true,
        },
    },
    indices: [
        { columns: ['email'], unique: true },
    ],
    relations: {
        sessions: {
            type: 'one-to-many',
            target: 'Session',
            inverseSide: 'user',
        },
        accounts: {
            type: 'one-to-many',
            target: 'Account',
            inverseSide: 'user',
        },
    },
})
