import { Entity, Index } from 'typeorm'
import { BaseEntity } from './base-entity'
import { CustomColumn } from '@/server/decorators/custom-column'

/**
 * Better-Auth 验证令牌表（verification）
 * 供 Better-Auth 1.7+ 邮箱验证/密码重置/短时令牌等流程使用，由 TypeORM 迁移管理。
 */
@Entity('verification')
@Index('idx_verification_identifier', ['identifier'])
export class Verification extends BaseEntity {
    @CustomColumn({ type: 'varchar', length: 255 })
    identifier: string

    @CustomColumn({ type: 'text' })
    value: string

    @CustomColumn({ type: 'datetime', name: 'expires_at' })
    expiresAt: Date
}
