/**
 * Locale Registry：项目 locale 的唯一事实源。
 *
 * - `nuxt.config.ts` 的 `i18n.locales` 由本文件生成，不在配置中另写一份。
 * - `zh-CN` 为默认语言（根路径无前缀），`en-US` 使用 `/en-US` 前缀。
 * - 文件保持零运行时依赖，便于 Vitest 单测与配置共用。
 */

export const LOCALE_CODES = ['zh-CN', 'en-US'] as const

export type LocaleCode = (typeof LOCALE_CODES)[number]

export const DEFAULT_LOCALE: LocaleCode = 'zh-CN'

export const LOCALE_COOKIE_KEY = 'ri_locale'

/** 词条模块：文件名与目录 `i18n/locales/<locale>/<module>.json` 一一对应 */
export const LOCALE_MESSAGE_MODULES = ['common', 'app', 'nav', 'auth', 'errors', 'feeds', 'features', 'hooks', 'customQueries', 'resources', 'hookLogs', 'admin'] as const

export type LocaleMessageModule = (typeof LOCALE_MESSAGE_MODULES)[number]

export interface LocaleDefinition {
    code: LocaleCode
    /** 语言切换器的展示名（非默认语言使用其自称） */
    name: string
    nativeName: string
    dir: 'ltr' | 'rtl'
    default: boolean
    enabled: boolean
    fallbackChain: LocaleCode[]
    /** `prefix_except_default` 下的路由前缀，默认语言为空字符串 */
    routePrefix: string
    switchable: boolean
    /** 传给 `@nuxtjs/i18n` 的 locale 文件（相对 `i18n/locales`） */
    files: string[]
}

export function getLocaleMessageFilePaths(locale: LocaleCode): string[] {
    return LOCALE_MESSAGE_MODULES.map((moduleName) => `${locale}/${moduleName}.json`)
}

export const LOCALE_REGISTRY: readonly LocaleDefinition[] = [
    {
        code: 'zh-CN',
        name: '简体中文',
        nativeName: '简体中文',
        dir: 'ltr',
        default: true,
        enabled: true,
        fallbackChain: ['zh-CN'],
        routePrefix: '',
        switchable: true,
        files: getLocaleMessageFilePaths('zh-CN'),
    },
    {
        code: 'en-US',
        name: 'English',
        nativeName: 'English',
        dir: 'ltr',
        default: false,
        enabled: true,
        fallbackChain: ['en-US', 'zh-CN'],
        routePrefix: '/en-US',
        switchable: true,
        files: getLocaleMessageFilePaths('en-US'),
    },
]

export const ENABLED_LOCALES = LOCALE_REGISTRY.filter((locale) => locale.enabled && locale.switchable)

const LOCALE_ALIASES: Readonly<Record<string, LocaleCode>> = {
    zh: 'zh-CN',
    'zh-cn': 'zh-CN',
    'zh-hans': 'zh-CN',
    zh_cn: 'zh-CN',
    'zh-hans-cn': 'zh-CN',
    en: 'en-US',
    'en-us': 'en-US',
    en_us: 'en-US',
    'en-gb': 'en-US',
}

/** 将任意来源的语言标识归一化为已登记的 LocaleCode；无法识别时返回 null */
export function normalizeLocaleCode(value?: string | null): LocaleCode | null {
    if (!value) {
        return null
    }
    const normalized = value.trim().toLowerCase()
    if (!normalized) {
        return null
    }
    return LOCALE_ALIASES[normalized] ?? null
}

/** 归一化并回退默认语言 */
export function resolveLocaleCode(value?: string | null): LocaleCode {
    return normalizeLocaleCode(value) ?? DEFAULT_LOCALE
}

export function getLocalePrefix(code: LocaleCode): string {
    return LOCALE_REGISTRY.find((locale) => locale.code === code)?.routePrefix ?? ''
}

const LOCALE_PREFIX_PATTERN = new RegExp(`^/(?:${LOCALE_CODES.map((code) => code.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?=/|$)`)

/** 去掉路径开头的 locale 前缀（`/en-US/feeds` → `/feeds`） */
export function stripLocalePrefix(path: string): string {
    const pathname = path.split('?')[0]?.split('#')[0] ?? '/'
    const withLeadingSlash = pathname.startsWith('/') ? pathname : `/${pathname}`
    const stripped = withLeadingSlash.replace(LOCALE_PREFIX_PATTERN, '')
    return stripped || '/'
}

/** 判断路径是否带 locale 前缀 */
export function hasLocalePrefix(path: string): boolean {
    const pathname = path.split('?')[0]?.split('#')[0] ?? '/'
    return LOCALE_PREFIX_PATTERN.test(pathname)
}
