import { Entity, OneToMany } from 'typeorm'
import { BaseEntity } from './base-entity'
import type { Session } from './session.entity'
import type { Account } from './account.entity'
import { CustomColumn } from '@/server/decorators/custom-column'

/**
 * 用户角色枚举
 */
export enum UserRole {
    ADMIN = 'admin',
    USER = 'user',
}

@Entity('user')
export class User extends BaseEntity {
    @CustomColumn({ type: 'varchar', length: 255, unique: true })
    email: string

    @CustomColumn({ type: 'varchar', length: 255, nullable: true })
    password?: string | null

    @CustomColumn({ type: 'varchar', length: 255, nullable: true })
    name: string | null

    @CustomColumn({ type: 'varchar', length: 255, default: UserRole.USER })
    role: UserRole

    @CustomColumn({ type: 'boolean', name: 'email_verified', default: false })
    emailVerified: boolean

    @CustomColumn({ type: 'text', nullable: true })
    image?: string | null

    @OneToMany('Session', 'user')
    sessions?: Session[]

    @OneToMany('Account', 'user')
    accounts?: Account[]
}
