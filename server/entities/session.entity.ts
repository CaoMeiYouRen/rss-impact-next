import { Entity, ManyToOne, JoinColumn, Index } from 'typeorm'
import { BaseEntity } from './base-entity'
import type { User } from './user.entity'
import { CustomColumn } from '@/server/decorators/custom-column'

/**
 * 用户会话实体
 * 存储用户登录会话信息
 */
@Entity('session')
@Index('idx_session_user_id', ['userId'])
export class Session extends BaseEntity {
    @CustomColumn({ type: 'datetime', name: 'expires_at' })
    expiresAt: Date

    @CustomColumn({ type: 'varchar', length: 255, unique: true })
    token: string

    @CustomColumn({ type: 'varchar', length: 255, name: 'ip_address', nullable: true })
    ipAddress?: string | null

    @CustomColumn({ type: 'text', name: 'user_agent', nullable: true })
    userAgent?: string | null

    @CustomColumn({ type: 'varchar', length: 255, name: 'user_id' })
    userId: string

    @ManyToOne('User', 'sessions', { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'user_id' })
    user?: User
}
