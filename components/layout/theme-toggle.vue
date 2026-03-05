<script setup lang="ts">
import { useTheme } from '~/composables/use-theme'

const { isDark, toggleTheme } = useTheme()
</script>

<template>
    <Button
        :icon="isDark ? 'pi pi-sun' : 'pi pi-moon'"
        severity="secondary"
        text
        :aria-label="isDark ? '切换到亮色模式' : '切换到暗色模式'"
        @click="toggleTheme"
    />
</template>
