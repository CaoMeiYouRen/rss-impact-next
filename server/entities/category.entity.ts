import { Entity, Index, ManyToMany, OneToMany } from 'typeorm'
import { BaseEntity } from './base-entity'
import type { CustomQuery } from './custom-query.entity'
import type { Feed } from './feed.entity'
import { CustomColumn } from '@/server/decorators/custom-column'

/**
 * 分类实体
 * 对齐旧版 `Category`：name（索引）、description。
 */
@Entity('category')
@Index('idx_category_user_id', ['userId'])
export class Category extends BaseEntity {
    @CustomColumn({ type: 'varchar', length: 255 })
    userId: string

    @CustomColumn({ type: 'varchar', length: 256, index: true })
    name: string

    @CustomColumn({ type: 'text', nullable: true })
    description?: string | null

    @OneToMany('Feed', 'category')
    feeds?: Feed[]

    @ManyToMany('CustomQuery', 'categories')
    customQueries?: CustomQuery[]
}
