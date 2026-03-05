import { Entity, ManyToOne, JoinColumn } from 'typeorm'
import { CustomColumn } from '../decorators/custom-column'
import { BaseEntity } from './base-entity'
import type { User } from './user.entity'

@Entity('session')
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
