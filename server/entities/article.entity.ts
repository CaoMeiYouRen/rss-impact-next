import { Entity, Index, ManyToOne, JoinColumn } from 'typeorm'
import { BaseEntity } from './base-entity'
import type { Feed } from './feed.entity'
import { CustomColumn } from '@/server/decorators/custom-column'

/**
 * 文章实体
 * 对齐旧版 `Article`：guid（去重）、link、title、content、contentSnippet、summary、aiSummary、
 * pubDate、author、categories、enclosureUrl、enclosureType、enclosureLength。
 * 新增 isRead 标记已读（旧版通过独立已读表实现，新版简化为字段 + 用户隔离）。
 * 新增全文抓取状态：fullTextStatus（pending/fetched/fallback/failed/skipped）、fullTextSource（rss/static）、fullTextScore（0-100）。
 * enclosureLengthFormat 为派生字段不入库。
 *
 * 索引说明：guid 与 pubDate 仅使用类级命名索引（idx_article_guid / idx_article_feed_pubdate），
 * 避免与字段级匿名索引重复导致冗余写入放大。
 */
@Entity('article')
@Index('idx_article_feed_pubdate', ['feedId', 'pubDate'])
@Index('idx_article_guid', ['guid'])
@Index('idx_article_user_id', ['userId'])
export class Article extends BaseEntity {
    @CustomColumn({ type: 'varchar', length: 255 })
    userId: string

    @CustomColumn({ type: 'varchar', length: 255, nullable: true })
    feedId?: string | null

    /** 文章唯一标识，用于防重复入库（非唯一索引，避免跨用户冲突） */
    @CustomColumn({ type: 'varchar', length: 2048 })
    guid: string

    @CustomColumn({ type: 'varchar', length: 2048, nullable: true })
    link?: string | null

    @CustomColumn({ type: 'varchar', length: 256, nullable: true })
    title?: string | null

    @CustomColumn({ type: 'text', nullable: true })
    content?: string | null

    @CustomColumn({ type: 'text', nullable: true })
    contentSnippet?: string | null

    @CustomColumn({ type: 'varchar', length: 1024, nullable: true })
    summary?: string | null

    @CustomColumn({ type: 'text', nullable: true })
    aiSummary?: string | null

    /** 全文抓取状态：pending/fetched/fallback/failed/skipped（旧数据/未启用全文为 skipped） */
    @CustomColumn({ type: 'varchar', length: 32, default: 'skipped' })
    fullTextStatus?: string

    /** 当前正文来源：rss/static */
    @CustomColumn({ type: 'varchar', length: 32, nullable: true })
    fullTextSource?: string | null

    /** 全文质量评分（0-100，未评分/失败为空） */
    @CustomColumn({ type: 'float', nullable: true })
    fullTextScore?: number | null

    @CustomColumn({ type: 'datetime', nullable: true })
    pubDate?: Date | null

    @CustomColumn({ type: 'varchar', length: 128, nullable: true })
    author?: string | null

    @CustomColumn({ type: 'json', nullable: true })
    categories?: string[] | null

    @CustomColumn({ type: 'text', nullable: true })
    enclosureUrl?: string | null

    @CustomColumn({ type: 'varchar', length: 128, nullable: true })
    enclosureType?: string | null

    @CustomColumn({ type: 'bigint', nullable: true })
    enclosureLength?: number | null

    @CustomColumn({ type: 'boolean', default: false })
    isRead?: boolean

    @ManyToOne('Feed', 'articles', { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'feed_id' })
    feed?: Feed | null
}
