import type { ComputedRef } from 'vue'
import type { CaomeiLocale } from 'caomei-ui'
import { resolveLocaleCode, type LocaleCode } from '@/i18n/config/locale-registry'

/**
 * 项目 locale（LocaleCode）→ caomei-ui 内建文案 locale 的显式映射。
 *
 * 新增语言时在此登记；`zh-CN` / `en-US` 已由 caomei-ui 预注册。未识别输入回退默认语言。
 */
const CAOMEI_LOCALE_MAP: Record<LocaleCode, CaomeiLocale> = {
    'zh-CN': 'zh-CN',
    'en-US': 'en-US',
}

export function toCaomeiLocale(code?: string | null): CaomeiLocale {
    return CAOMEI_LOCALE_MAP[resolveLocaleCode(code)]
}

/**
 * 组件库内建文案语言，跟随应用当前 i18n locale，由 `app.vue` 传给 `<CaomeiConfigProvider>`。
 */
export function useCaomeiLocale(): ComputedRef<CaomeiLocale> {
    const { locale } = useI18n()
    return computed(() => toCaomeiLocale(locale.value))
}
