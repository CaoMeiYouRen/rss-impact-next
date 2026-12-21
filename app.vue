<script setup lang="ts">
import '~/assets/css/main.css'
import { getThemeInitScript } from '~/utils/shared/theme'

const { t, locale } = useI18n()
const caomeiLocale = useCaomeiLocale()

useHead(() => ({
    title: t('app.title'),
    htmlAttrs: {
        lang: locale.value,
    },
    meta: [
        { name: 'description', content: t('app.description') },
    ],
    script: [
        {
            key: 'ri-theme-init',
            innerHTML: getThemeInitScript(),
        },
    ],
}))
</script>

<template>
    <CaomeiToastProvider>
        <CaomeiConfirmDialog>
            <CaomeiTooltipProvider>
                <CaomeiConfigProvider :locale="caomeiLocale">
                    <NuxtLayout>
                        <NuxtPage />
                    </NuxtLayout>
                </CaomeiConfigProvider>
            </CaomeiTooltipProvider>
        </CaomeiConfirmDialog>
    </CaomeiToastProvider>
</template>
