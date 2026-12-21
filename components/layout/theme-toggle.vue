<script setup lang="ts">
import type { Component } from 'vue'
import { Monitor, Moon, Sun } from '@lucide/vue'
import { useAppTheme, type ThemeMode } from '~/composables/use-theme'

const { t } = useI18n()
const { mode, setMode } = useAppTheme()

interface ThemeOption {
    value: ThemeMode
    labelKey: string
    icon: Component
}

const options: ThemeOption[] = [
    { value: 'light', labelKey: 'theme.light', icon: Sun },
    { value: 'dark', labelKey: 'theme.dark', icon: Moon },
    { value: 'system', labelKey: 'theme.system', icon: Monitor },
]

const currentOption = computed(() => options.find((option) => option.value === mode.value) ?? options[2]!)
const currentLabel = computed(() => t(currentOption.value.labelKey))
const triggerIcon = computed(() => currentOption.value.icon)

function handleModeChange(value: string | number | undefined): void {
    if (value === 'light' || value === 'dark' || value === 'system') {
        setMode(value)
    }
}
</script>

<template>
    <CaomeiDropdownMenu>
        <CaomeiDropdownMenuTrigger as-child unstyled>
            <CaomeiButton
                icon-only
                variant="ghost"
                :label="t('theme.toggleLabel')"
                :tooltip="t('theme.current', {mode: currentLabel})"
                data-testid="theme-toggle"
            >
                <template #icon>
                    <component :is="triggerIcon" aria-hidden="true" />
                </template>
            </CaomeiButton>
        </CaomeiDropdownMenuTrigger>
        <CaomeiDropdownMenuContent
            align="end"
            :aria-label="t('theme.menu')"
        >
            <CaomeiDropdownMenuLabel>{{ t('theme.menu') }}</CaomeiDropdownMenuLabel>
            <CaomeiDropdownMenuRadioGroup
                :model-value="mode"
                @update:model-value="handleModeChange"
            >
                <CaomeiDropdownMenuRadioItem
                    v-for="option in options"
                    :key="option.value"
                    :value="option.value"
                >
                    {{ t(option.labelKey) }}
                </CaomeiDropdownMenuRadioItem>
            </CaomeiDropdownMenuRadioGroup>
        </CaomeiDropdownMenuContent>
    </CaomeiDropdownMenu>
</template>
