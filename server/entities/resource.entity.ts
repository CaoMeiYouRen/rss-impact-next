import { Entity, Index, type ValueTransformer } from 'typeorm'
import { BaseEntity } from './base-entity'
import { CustomColumn } from '@/server/decorators/custom-column'
import type { ResourceStatus } from '@/lib/resources/constants'

/** PostgreSQL bigint 以字符串返回，统一转换为 number */
const bigintNumberTransformer: ValueTransformer = {
    to: (value: number | null | undefined) => value,
    from: (value: unknown): number | null => {
        if (value === null || value === undefined) {
            return null
        }
        return typeof value === 'number' ? value : Number(value)
    },
}

/**
 * 资源实体
 * 对齐旧版 `Resource`：url、name、path、type、size、hash、status；sizeFormat 为派生字段不入库。
 */
@Entity('resource')
@Index('idx_resource_user_id', ['userId'])
@Index('idx_resource_hash', ['hash'])
export class Resource extends BaseEntity {
    @CustomColumn({ type: 'varchar', length: 255 })
    userId: string

    @CustomColumn({ type: 'text' })
    url: string

    @CustomColumn({ type: 'varchar', length: 1024, nullable: true })
    name?: string | null

    @CustomColumn({ type: 'varchar', length: 2048, nullable: true })
    path?: string | null

    @CustomColumn({ type: 'varchar', length: 128, nullable: true })
    type?: string | null

    @CustomColumn({ type: 'bigint', nullable: true, transformer: bigintNumberTransformer })
    size?: number | null

    @CustomColumn({ type: 'varchar', length: 128 })
    hash: string

    @CustomColumn({ type: 'varchar', length: 16 })
    status: ResourceStatus
}
