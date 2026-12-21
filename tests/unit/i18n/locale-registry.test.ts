import { describe, expect, it } from 'vitest'
import zhCommon from '@/i18n/locales/zh-CN/common.json'
import zhApp from '@/i18n/locales/zh-CN/app.json'
import zhNav from '@/i18n/locales/zh-CN/nav.json'
import zhAuth from '@/i18n/locales/zh-CN/auth.json'
import zhErrors from '@/i18n/locales/zh-CN/errors.json'
import zhFeeds from '@/i18n/locales/zh-CN/feeds.json'
import zhFeatures from '@/i18n/locales/zh-CN/features.json'
import enCommon from '@/i18n/locales/en-US/common.json'
import enApp from '@/i18n/locales/en-US/app.json'
import enNav from '@/i18n/locales/en-US/nav.json'
import enAuth from '@/i18n/locales/en-US/auth.json'
import enErrors from '@/i18n/locales/en-US/errors.json'
import enFeeds from '@/i18n/locales/en-US/feeds.json'
import enFeatures from '@/i18n/locales/en-US/features.json'
import {
    DEFAULT_LOCALE,
    ENABLED_LOCALES,
    LOCALE_CODES,
    LOCALE_COOKIE_KEY,
    LOCALE_MESSAGE_MODULES,
    LOCALE_REGISTRY,
    getLocaleMessageFilePaths,
    getLocalePrefix,
    hasLocalePrefix,
    normalizeLocaleCode,
    resolveLocaleCode,
    stripLocalePrefix,
} from '@/i18n/config/locale-registry'
import { toCaomeiLocale } from '@/composables/use-caomei-locale'

function flattenKeys(value: unknown, prefix = ''): string[] {
    if (typeof value !== 'object' || value === null) {
        return [prefix]
    }
    return Object.entries(value as Record<string, unknown>).flatMap(([key, child]) => {
        const next = prefix ? `${prefix}.${key}` : key
        return flattenKeys(child, next)
    })
}

function flattenValues(value: unknown): string[] {
    if (typeof value === 'string') {
        return [value]
    }
    if (typeof value !== 'object' || value === null) {
        return []
    }
    return Object.values(value as Record<string, unknown>).flatMap(flattenValues)
}

describe('locale registry', () => {
    it('默认语言与启用语言符合 S1.1 决策', () => {
        expect(DEFAULT_LOCALE).toBe('zh-CN')
        expect(LOCALE_CODES).toEqual(['zh-CN', 'en-US'])
        expect(LOCALE_COOKIE_KEY).toBe('ri_locale')
        expect(ENABLED_LOCALES.map((locale) => locale.code)).toEqual(['zh-CN', 'en-US'])
        expect(LOCALE_REGISTRY.find((locale) => locale.code === 'zh-CN')?.routePrefix).toBe('')
        expect(LOCALE_REGISTRY.find((locale) => locale.code === 'en-US')?.routePrefix).toBe('/en-US')
        expect(getLocalePrefix('en-US')).toBe('/en-US')
        expect(getLocaleMessageFilePaths('zh-CN')).toEqual(LOCALE_MESSAGE_MODULES.map((moduleName) => `zh-CN/${moduleName}.json`))
    })

    it('语言别名归一化', () => {
        expect(normalizeLocaleCode('zh')).toBe('zh-CN')
        expect(normalizeLocaleCode('zh-Hans')).toBe('zh-CN')
        expect(normalizeLocaleCode('en-us')).toBe('en-US')
        expect(normalizeLocaleCode('en_US')).toBe('en-US')
        expect(normalizeLocaleCode('fr-FR')).toBeNull()
        expect(resolveLocaleCode('fr-FR')).toBe('zh-CN')
        expect(toCaomeiLocale('en-US')).toBe('en-US')
        expect(toCaomeiLocale('unknown')).toBe('zh-CN')
    })

    it('剥离与识别 locale 路由前缀', () => {
        expect(stripLocalePrefix('/en-US')).toBe('/')
        expect(stripLocalePrefix('/en-US/feeds?x=1')).toBe('/feeds')
        expect(stripLocalePrefix('/en-US/login')).toBe('/login')
        expect(stripLocalePrefix('/feeds')).toBe('/feeds')
        expect(stripLocalePrefix('/english')).toBe('/english')
        expect(hasLocalePrefix('/en-US/about')).toBe(true)
        expect(hasLocalePrefix('/about')).toBe(false)
    })

    it('zh-CN 与 en-US 词条 key 完全对齐且无空值', () => {
        const zhMessages = [zhCommon, zhApp, zhNav, zhAuth, zhErrors, zhFeeds, zhFeatures]
        const enMessages = [enCommon, enApp, enNav, enAuth, enErrors, enFeeds, enFeatures]
        const zhKeys = zhMessages.flatMap((messages) => flattenKeys(messages)).sort()
        const enKeys = enMessages.flatMap((messages) => flattenKeys(messages)).sort()
        expect(new Set(zhKeys).size).toBe(zhKeys.length)
        expect(zhKeys).toEqual(enKeys)
        for (const message of [...zhMessages, ...enMessages]) {
            for (const value of flattenValues(message)) {
                expect(value.trim().length).toBeGreaterThan(0)
            }
        }
    })
})
