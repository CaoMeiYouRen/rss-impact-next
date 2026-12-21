import { Entity, Index, JoinColumn, JoinTable, ManyToMany, ManyToOne } from 'typeorm'
import { BaseEntity } from './base-entity'
import type { Article } from './article.entity'
import type { Feed } from './feed.entity'
import type { Hook } from './hook.entity'
import { CustomColumn } from '@/server/decorators/custom-column'
import type { HookLogStatus, HookLogType } from '@/lib/hooks/types'

/**
 * Hook 执行日志实体（对齐旧版 `WebhookLog`，表名使用 hook_log）
 * 仅记录 notification / webhook 两类执行结果；data 与 headers 写入前需脱敏截断。
 */
@Entity('hook_log')
@Index('idx_hook_log_user_id', ['userId'])
@Index('idx_hook_log_feed_created', ['feedId', 'createdAt'])
@Index('idx_hook_log_hook_id', ['hookId'])
export class HookLog extends BaseEntity {
    @CustomColumn({ type: 'varchar', length: 255 })
    userId: string

    @CustomColumn({ type: 'varchar', length: 255, nullable: true })
    hookId?: string | null

    @CustomColumn({ type: 'varchar', length: 255, nullable: true })
    feedId?: string | null

    @CustomColumn({ type: 'varchar', length: 16 })
    type: HookLogType

    @CustomColumn({ type: 'varchar', length: 16 })
    status: HookLogStatus

    @CustomColumn({ type: 'integer', nullable: true })
    statusCode?: number | null

    @CustomColumn({ type: 'varchar', length: 128, nullable: true })
    statusText?: string | null

    @CustomColumn({ type: 'json', nullable: true })
    data?: unknown

    @CustomColumn({ type: 'json', nullable: true })
    headers?: Record<string, unknown> | null

    @CustomColumn({ type: 'integer', default: 0 })
    retryCount: number

    @ManyToOne('Hook', 'logs', { onDelete: 'SET NULL' })
    @JoinColumn({ name: 'hook_id' })
    hook?: Hook | null

    @ManyToOne('Feed', 'logs', { onDelete: 'SET NULL' })
    @JoinColumn({ name: 'feed_id' })
    feed?: Feed | null


    @ManyToMany('Article')
    @JoinTable({
        name: 'hook_log_articles',
        joinColumn: { name: 'hook_log_id', referencedColumnName: 'id' },
        inverseJoinColumn: { name: 'article_id', referencedColumnName: 'id' },
    })
    articles?: Article[]
}
