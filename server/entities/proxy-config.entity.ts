import { Entity, Index, OneToMany } from 'typeorm'
import { BaseEntity } from './base-entity'
import type { Feed } from './feed.entity'
import type { Hook } from './hook.entity'
import { CustomColumn } from '@/server/decorators/custom-column'

/**
 * 代理配置实体
 * 对齐旧版 `ProxyConfig`：name、url（支持 http/https/socks/socks5）。
 */
@Entity('proxy_config')
@Index('idx_proxy_config_user_id', ['userId'])
export class ProxyConfig extends BaseEntity {
    @CustomColumn({ type: 'varchar', length: 255 })
    userId: string

    @CustomColumn({ type: 'varchar', length: 256, index: true })
    name: string

    @CustomColumn({ type: 'varchar', length: 2048 })
    url: string

    @OneToMany('Feed', 'proxyConfig')
    feeds?: Feed[]

    @OneToMany('Hook', 'proxyConfig')
    hooks?: Hook[]
}
