import { Entity, Index, JoinColumn, ManyToMany, ManyToOne, OneToMany } from 'typeorm'
import { BaseEntity } from './base-entity'
import type { Category } from './category.entity'
import type { ProxyConfig } from './proxy-config.entity'
import type { Article } from './article.entity'
import type { CustomQuery } from './custom-query.entity'
import type { Hook } from './hook.entity'
import type { HookLog } from './hook-log.entity'
import { CustomColumn } from '@/server/decorators/custom-column'

/**
 * 订阅源实体
 * 对齐旧版 `Feed`：url、title、description、imageUrl、cron、isEnabled、categoryId、isFullText、proxyConfigId、maxRetries。
 * 新增采集状态字段：lastFetchedAt / lastErrorAt / lastErrorMessage。
 * 与 Hook / CustomQuery 的多对多关系由对端显式声明连接表（feed_hooks / feed_custom_queries）。
 */
@Entity('feed')
@Index('idx_feed_user_id', ['userId'])
export class Feed extends BaseEntity {
    @CustomColumn({ type: 'varchar', length: 255 })
    userId: string

    @CustomColumn({ type: 'varchar', length: 2048, index: true })
    url: string

    @CustomColumn({ type: 'varchar', length: 256, index: true })
    title: string

    @CustomColumn({ type: 'text', nullable: true })
    description?: string | null

    @CustomColumn({ type: 'varchar', length: 2048, nullable: true })
    imageUrl?: string | null

    /** 抓取 cron 频率，默认每 10 分钟（对齐旧版 RssCron） */
    @CustomColumn({ type: 'varchar', length: 256, default: 'EVERY_10_MINUTES' })
    cron: string

    @CustomColumn({ type: 'boolean', default: true })
    isEnabled: boolean

    @CustomColumn({ type: 'varchar', length: 255, nullable: true })
    categoryId?: string | null

    /** 是否抓取全文（对齐旧版 isFetchFullText） */
    @CustomColumn({ type: 'boolean', default: false })
    isFullText: boolean

    @CustomColumn({ type: 'varchar', length: 255, nullable: true })
    proxyConfigId?: string | null

    @CustomColumn({ type: 'integer', default: 0 })
    maxRetries?: number

    /** 最近一次成功抓取时间 */
    @CustomColumn({ type: 'datetime', nullable: true })
    lastFetchedAt?: Date | null

    /** 最近一次抓取失败时间 */
    @CustomColumn({ type: 'datetime', nullable: true })
    lastErrorAt?: Date | null

    /** 最近一次抓取失败原因 */
    @CustomColumn({ type: 'text', nullable: true })
    lastErrorMessage?: string | null

    @ManyToOne('Category', 'feeds', { onDelete: 'SET NULL' })
    @JoinColumn({ name: 'category_id' })
    category?: Category | null

    @ManyToOne('ProxyConfig', 'feeds', { onDelete: 'SET NULL' })
    @JoinColumn({ name: 'proxy_config_id' })
    proxyConfig?: ProxyConfig | null

    @OneToMany('Article', 'feed')
    articles?: Article[]

    @ManyToMany('Hook', 'feeds')
    hooks?: Hook[]

    @ManyToMany('CustomQuery', 'feeds')
    customQueries?: CustomQuery[]

    @OneToMany('HookLog', 'feed')
    logs?: HookLog[]
}
