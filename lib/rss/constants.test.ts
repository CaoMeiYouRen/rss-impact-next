import { describe, it, expect } from 'vitest'
import { getCronIntervalMs, RssCron, RSS_CRON_DEFAULT, RSS_CRON_OPTIONS } from './constants'

describe('RssCron 常量', () => {
    it('包含全部旧版频率（5 分钟 ~ 每天）', () => {
        const keys = Object.keys(RssCron)
        expect(keys).toEqual([
            'EVERY_5_MINUTES',
            'EVERY_10_MINUTES',
            'EVERY_20_MINUTES',
            'EVERY_30_MINUTES',
            'EVERY_1_HOUR',
            'EVERY_2_HOURS',
            'EVERY_3_HOURS',
            'EVERY_4_HOURS',
            'EVERY_6_HOURS',
            'EVERY_8_HOURS',
            'EVERY_12_HOURS',
            'EVERY_DAY',
        ])
    })

    it('每个频率均含 label / cron / intervalMs', () => {
        for (const item of Object.values(RssCron)) {
            expect(typeof item.label).toBe('string')
            expect(typeof item.cron).toBe('string')
            expect(item.intervalMs).toBeGreaterThan(0)
        }
    })

    it('频率间隔随粒度递增', () => {
        const intervals = Object.values(RssCron).map((item) => item.intervalMs)
        for (let i = 1; i < intervals.length; i++) {
            expect(intervals[i]!).toBeGreaterThan(intervals[i - 1]!)
        }
    })

    it('选项列表与枚举对齐', () => {
        expect(RSS_CRON_OPTIONS).toHaveLength(Object.keys(RssCron).length)
        expect(RSS_CRON_OPTIONS[0]).toEqual({ value: 'EVERY_5_MINUTES', label: '每5分钟' })
    })
})

describe('getCronIntervalMs', () => {
    it('已知频率返回对应间隔', () => {
        expect(getCronIntervalMs('EVERY_5_MINUTES')).toBe(5 * 60 * 1000)
        expect(getCronIntervalMs('EVERY_DAY')).toBe(24 * 60 * 60 * 1000)
    })

    it('未知配置回退到默认频率（EVERY_10_MINUTES），避免错误配置导致高频抓取', () => {
        const fallback = RssCron[RSS_CRON_DEFAULT].intervalMs
        expect(getCronIntervalMs('INVALID_CRON')).toBe(fallback)
        expect(getCronIntervalMs('')).toBe(fallback)
    })
})
