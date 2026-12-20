<script setup lang="ts">
import { useAppTheme } from '~/composables/use-theme'

const { isDark, toggleTheme } = useAppTheme()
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
