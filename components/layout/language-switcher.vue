<script setup lang="ts">
import type { CaomeiLocale } from 'caomei-ui'
import { ENABLED_LOCALES } from '~/i18n/config/locale-registry'
import { toCaomeiLocale } from '~/composables/use-caomei-locale'

const { t, locale, setLocale } = useI18n()

const locales = computed<CaomeiLocale[]>(() => ENABLED_LOCALES.map((item) => item.code as CaomeiLocale))
const currentLocale = computed(() => toCaomeiLocale(locale.value))

async function handleLocaleChange(code: CaomeiLocale): Promise<void> {
    if (code === currentLocale.value) {
        return
    }
    const target = ENABLED_LOCALES.find((item) => item.code === code)
    if (!target) {
        return
    }
    await setLocale(target.code)
}
</script>

<template>
    <div class="language-switcher" data-testid="language-switcher">
        <CaomeiLanguageSwitcher
            :locales="locales"
            :model-value="currentLocale"
            :label="t('language.label')"
            @update:model-value="handleLocaleChange"
        />
    </div>
</template>
