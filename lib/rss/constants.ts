/**
 * RSS 抓取频率常量（对齐旧版 RssCron）
 *
 * cron 表达式语义与旧版保持一致（6 位/5 位混合为旧版原样），
 * 调度层实际使用 intervalMs 判断订阅源是否到期。
 */

export const RssCron = {
    EVERY_5_MINUTES: {
        label: '每5分钟',
        cron: '0 */5 * * * *',
        intervalMs: 5 * 60 * 1000,
    },
    EVERY_10_MINUTES: {
        label: '每10分钟',
        cron: '0 */10 * * * *',
        intervalMs: 10 * 60 * 1000,
    },
    EVERY_20_MINUTES: {
        label: '每20分钟',
        cron: '0 */20 * * * *',
        intervalMs: 20 * 60 * 1000,
    },
    EVERY_30_MINUTES: {
        label: '每30分钟',
        cron: '0 */30 * * * *',
        intervalMs: 30 * 60 * 1000,
    },
    EVERY_1_HOUR: {
        label: '每1小时',
        cron: '0 0-23/1 * * *',
        intervalMs: 60 * 60 * 1000,
    },
    EVERY_2_HOURS: {
        label: '每2小时',
        cron: '0 0-23/2 * * *',
        intervalMs: 2 * 60 * 60 * 1000,
    },
    EVERY_3_HOURS: {
        label: '每3小时',
        cron: '0 0-23/3 * * *',
        intervalMs: 3 * 60 * 60 * 1000,
    },
    EVERY_4_HOURS: {
        label: '每4小时',
        cron: '0 0-23/4 * * *',
        intervalMs: 4 * 60 * 60 * 1000,
    },
    EVERY_6_HOURS: {
        label: '每6小时',
        cron: '0 0-23/6 * * *',
        intervalMs: 6 * 60 * 60 * 1000,
    },
    EVERY_8_HOURS: {
        label: '每8小时',
        cron: '0 0-23/8 * * *',
        intervalMs: 8 * 60 * 60 * 1000,
    },
    EVERY_12_HOURS: {
        label: '每12小时',
        cron: '0 0-23/12 * * *',
        intervalMs: 12 * 60 * 60 * 1000,
    },
    EVERY_DAY: {
        label: '每天0点',
        cron: '0 0 * * *',
        intervalMs: 24 * 60 * 60 * 1000,
    },
} as const

export type RssCronType = keyof typeof RssCron

/** 默认抓取频率（与 Feed 实体默认值一致） */
export const RSS_CRON_DEFAULT: RssCronType = 'EVERY_10_MINUTES'

/** cron 频率选项列表（供 API/页面下拉使用） */
export const RSS_CRON_OPTIONS = Object.entries(RssCron).map(([value, item]) => ({
    value,
    label: item.label,
}))

/**
 * 获取 cron 频率对应的毫秒间隔
 *
 * @param cron RssCronType 枚举值；未知配置回退到默认频率，避免错误配置导致高频抓取
 */
export function getCronIntervalMs(cron: string): number {
    const item = RssCron[cron as RssCronType]
    return item?.intervalMs ?? RssCron[RSS_CRON_DEFAULT].intervalMs
}
