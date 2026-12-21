import { randomUUID } from 'node:crypto'
import { BeforeInsert, Entity, Index, JoinTable, ManyToMany } from 'typeorm'
import { BaseEntity } from './base-entity'
import type { Category } from './category.entity'
import type { Feed } from './feed.entity'
import { CustomColumn } from '@/server/decorators/custom-column'
import type { HookFilter, HookFilterOut } from '@/lib/hooks/types'
import {
    CUSTOM_QUERY_FORMATS,
    CUSTOM_QUERY_KEY_PREFIX,
    type CustomQueryFormat,
    type CustomQueryScope,
} from '@/lib/custom-query/constants'

/**
 * 自定义查询实体
 * 对齐旧版 `CustomQuery`：name、scope、format、AI 摘要开关、key、filter、filterout、
 * categories / feeds 多对多关联；url 为派生字段不落库。
 */
@Entity('custom_query')
@Index('idx_custom_query_user_id', ['userId'])
@Index('idx_custom_query_key', ['key'], { unique: true })
export class CustomQuery extends BaseEntity {
    @CustomColumn({ type: 'varchar', length: 255 })
    userId: string

    @CustomColumn({ type: 'varchar', length: 256 })
    name: string

    @CustomColumn({ type: 'varchar', length: 32, default: 'all' })
    scope: CustomQueryScope

    @CustomColumn({ type: 'varchar', length: 32, default: CUSTOM_QUERY_FORMATS[0] })
    format: CustomQueryFormat

    @CustomColumn({ type: 'boolean', default: false })
    useAiSummary: boolean

    @CustomColumn({ type: 'boolean', default: false })
    appendAiSummary: boolean

    @CustomColumn({ type: 'varchar', length: 256, nullable: true })
    key?: string | null

    @CustomColumn({ type: 'json', default: '{}' })
    filter: HookFilter

    @CustomColumn({ type: 'json', default: '{}' })
    filterout: HookFilterOut

    @ManyToMany('Category', 'customQueries')
    @JoinTable({
        name: 'category_custom_queries',
        joinColumn: { name: 'custom_query_id', referencedColumnName: 'id' },
        inverseJoinColumn: { name: 'category_id', referencedColumnName: 'id' },
    })
    categories?: Category[]

    @ManyToMany('Feed', 'customQueries')
    @JoinTable({
        name: 'feed_custom_queries',
        joinColumn: { name: 'custom_query_id', referencedColumnName: 'id' },
        inverseJoinColumn: { name: 'feed_id', referencedColumnName: 'id' },
    })
    feeds?: Feed[]

    @BeforeInsert()
    private ensureKey(): void {
        if (this.key === undefined || this.key === null || this.key.length === 0) {
            this.key = `${CUSTOM_QUERY_KEY_PREFIX}:${randomUUID()}`
        }
    }
}
