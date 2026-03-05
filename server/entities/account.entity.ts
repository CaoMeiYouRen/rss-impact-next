import { EntitySchema } from 'typeorm'
import type { User } from './user.entity'

/**
 * 账户提供商枚举
 */
export enum AccountProvider {
    GOOGLE = 'google',
    GITHUB = 'github',
    EMAIL = 'email',
}

/**
 * 账户实体接口
 * 存储用户的第三方登录账户信息
 */
export interface Account {
    id: string
    user_id: string
    provider: AccountProvider
    provider_id: string
    profile_data: Record<string, unknown> | null
    created_at: Date
    user?: User
}

/**
 * 账户实体 Schema
 * 使用 EntitySchema API 定义，避免装饰器在 ESM/Nitro 环境中的循环依赖问题
 */
export const AccountSchema = new EntitySchema<Account>({
    name: 'Account',
    tableName: 'accounts',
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
        provider: {
            type: 'varchar',
            length: '20',
        },
        provider_id: {
            type: 'varchar',
            length: '255',
        },
        profile_data: {
            type: 'json',
            nullable: true,
        },
        created_at: {
            type: 'datetime',
            createDate: true,
        },
    },
    indices: [
        { columns: ['user_id'] },
        { columns: ['provider'] },
    ],
    relations: {
        user: {
            type: 'many-to-one',
            target: 'User',
            inverseSide: 'accounts',
            joinColumn: { name: 'user_id' },
            onDelete: 'CASCADE',
        },
    },
})
