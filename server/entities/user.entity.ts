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
    password?: string | null
    name: string | null
    role: UserRole
    emailVerified: boolean
    image?: string | null
    createdAt: Date
    updatedAt: Date
    sessions?: Session[]
    accounts?: Account[]
}

/**
 * 用户实体 Schema
 * 使用 EntitySchema API 定义，避免装饰器在 ESM/Nitro 环境中的循环依赖问题
 */
export const UserSchema = new EntitySchema<User>({
    name: 'User',
    tableName: 'user',
    columns: {
        id: {
            type: 'varchar',
            length: '255',
            primary: true,
        },
        email: {
            type: 'varchar',
            length: '255',
            unique: true,
        },
        password: {
            type: 'varchar',
            length: '255',
            nullable: true,
        },
        name: {
            type: 'varchar',
            length: '255',
            nullable: true,
        },
        role: {
            type: 'varchar',
            length: '255',
            default: UserRole.USER,
        },
        emailVerified: {
            type: 'boolean',
            name: 'email_verified',
            default: false,
        },
        image: {
            type: 'text',
            nullable: true,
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
