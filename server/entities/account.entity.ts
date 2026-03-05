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
    accountId: string
    providerId: string
    userId: string
    accessToken?: string | null
    refreshToken?: string | null
    idToken?: string | null
    accessTokenExpiresAt?: Date | null
    refreshTokenExpiresAt?: Date | null
    scope?: string | null
    password?: string | null
    createdAt: Date
    updatedAt: Date
    user?: User
}

/**
 * 账户实体 Schema
 * 使用 EntitySchema API 定义，避免装饰器在 ESM/Nitro 环境中的循环依赖问题
 */
export const AccountSchema = new EntitySchema<Account>({
    name: 'Account',
    tableName: 'account',
    columns: {
        id: {
            type: 'varchar',
            length: '255',
            primary: true,
        },
        accountId: {
            type: 'varchar',
            length: '255',
            name: 'account_id',
        },
        providerId: {
            type: 'varchar',
            length: '255',
            name: 'provider_id',
        },
        userId: {
            type: 'varchar',
            length: '255',
            name: 'user_id',
        },
        accessToken: {
            type: 'text',
            name: 'access_token',
            nullable: true,
        },
        refreshToken: {
            type: 'text',
            name: 'refresh_token',
            nullable: true,
        },
        idToken: {
            type: 'text',
            name: 'id_token',
            nullable: true,
        },
        accessTokenExpiresAt: {
            type: 'datetime',
            name: 'access_token_expires_at',
            nullable: true,
        },
        refreshTokenExpiresAt: {
            type: 'datetime',
            name: 'refresh_token_expires_at',
            nullable: true,
        },
        scope: {
            type: 'text',
            nullable: true,
        },
        password: {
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
        { columns: ['userId'] },
    ],
    relations: {
        user: {
            type: 'many-to-one',
            target: 'User',
            inverseSide: 'accounts',
            joinColumn: { name: 'userId' },
            onDelete: 'CASCADE',
        },
    },
})
