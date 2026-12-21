import { Entity, Index, JoinColumn, JoinTable, ManyToMany, ManyToOne, OneToMany } from 'typeorm'
import { BaseEntity } from './base-entity'
import type { Feed } from './feed.entity'
import type { HookLog } from './hook-log.entity'
import type { ProxyConfig } from './proxy-config.entity'
import { CustomColumn } from '@/server/decorators/custom-column'
import type { HookFilter, HookFilterOut, HookType } from '@/lib/hooks/types'

/**
 * Hook 实体
 * 对齐旧版 `Hook`：name、type（6 类）、config（JSON）、filter、filterout、isReversed、proxyConfigId、feeds。
 */
@Entity('hook')
@Index('idx_hook_user_id', ['userId'])
@Index('idx_hook_name', ['name'])
export class Hook extends BaseEntity {
    @CustomColumn({ type: 'varchar', length: 255 })
    userId: string

    @CustomColumn({ type: 'varchar', length: 256 })
    name: string

    @CustomColumn({ type: 'varchar', length: 128 })
    type: HookType

    @CustomColumn({ type: 'json', default: '{}' })
    config: Record<string, unknown>

    @CustomColumn({ type: 'json', default: '{}' })
    filter: HookFilter

    @CustomColumn({ type: 'json', default: '{}' })
    filterout: HookFilterOut

    @CustomColumn({ type: 'boolean', default: false })
    isReversed: boolean

    @CustomColumn({ type: 'varchar', length: 255, nullable: true })
    proxyConfigId?: string | null

    @ManyToOne('ProxyConfig', 'hooks', { onDelete: 'SET NULL' })
    @JoinColumn({ name: 'proxy_config_id' })
    proxyConfig?: ProxyConfig | null

    @OneToMany('HookLog', 'hook')
    logs?: HookLog[]

    @ManyToMany('Feed', 'hooks')
    @JoinTable({
        name: 'feed_hooks',
        joinColumn: { name: 'hook_id', referencedColumnName: 'id' },
        inverseJoinColumn: { name: 'feed_id', referencedColumnName: 'id' },
    })
    feeds?: Feed[]
}
