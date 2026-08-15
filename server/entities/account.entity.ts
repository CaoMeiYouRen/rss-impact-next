import { Entity, ManyToOne, JoinColumn, Index } from 'typeorm'
import { BaseEntity } from './base-entity'
import type { User } from './user.entity'
import { CustomColumn } from '@/server/decorators/custom-column'

/**
 * 账户提供商枚举
 */
export enum AccountProvider {
    GOOGLE = 'google',
    GITHUB = 'github',
    EMAIL = 'email',
}

/**
 * 用户账户实体
 * 存储用户的第三方账户或本地账户信息
 */
@Entity('account')
@Index('idx_account_user_id', ['userId'])
export class Account extends BaseEntity {
    @CustomColumn({ type: 'varchar', length: 255, name: 'account_id' })
    accountId: string

    @CustomColumn({ type: 'varchar', length: 255, name: 'provider_id' })
    providerId: string

    @CustomColumn({ type: 'varchar', length: 255, name: 'user_id' })
    userId: string

    @CustomColumn({ type: 'text', name: 'access_token', nullable: true })
    accessToken?: string | null

    @CustomColumn({ type: 'text', name: 'refresh_token', nullable: true })
    refreshToken?: string | null

    @CustomColumn({ type: 'text', name: 'id_token', nullable: true })
    idToken?: string | null

    @CustomColumn({ type: 'datetime', name: 'access_token_expires_at', nullable: true })
    accessTokenExpiresAt?: Date | null

    @CustomColumn({ type: 'datetime', name: 'refresh_token_expires_at', nullable: true })
    refreshTokenExpiresAt?: Date | null

    @CustomColumn({ type: 'text', nullable: true })
    scope?: string | null

    @CustomColumn({ type: 'text', nullable: true })
    password?: string | null

    @ManyToOne('User', 'accounts', { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'user_id' })
    user?: User
}
