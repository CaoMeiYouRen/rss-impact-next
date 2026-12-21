import { Entity, Index } from 'typeorm'
import { BaseEntity } from './base-entity'
import { CustomColumn } from '@/server/decorators/custom-column'
import { getDateType } from '@/server/database/type'

/**
 * 每日计数实体（全局统计，供管理端日统计使用）
 * 对齐旧版 `DailyCount`：按日统计文章/资源/日志/订阅源/分类/Hook/查询/代理/用户数量。
 */
@Entity('daily_count')
@Index('idx_daily_count_date', ['date'])
@Index('idx_daily_count_raw_date', ['rawDate'])
export class DailyCount extends BaseEntity {
    @CustomColumn({ type: 'varchar', length: 16 })
    date: string

    @CustomColumn({ type: getDateType(), nullable: true })
    rawDate?: Date | null

    @CustomColumn({ type: 'integer', default: 0 })
    articleCount: number

    @CustomColumn({ type: 'integer', default: 0 })
    resourceCount: number

    @CustomColumn({ type: 'integer', default: 0 })
    webhookLogCount: number

    @CustomColumn({ type: 'integer', default: 0 })
    feedCount: number

    @CustomColumn({ type: 'integer', default: 0 })
    categoryCount: number

    @CustomColumn({ type: 'integer', default: 0 })
    hookCount: number

    @CustomColumn({ type: 'integer', default: 0 })
    customQueryCount: number

    @CustomColumn({ type: 'integer', default: 0 })
    proxyConfigCount: number

    @CustomColumn({ type: 'integer', default: 0 })
    userCount: number
}
