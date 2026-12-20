<script setup lang="ts">
import { useAppTheme } from '~/composables/use-theme'

const { isDark, toggleTheme } = useAppTheme()
const emit = defineEmits<{
    (e: 'toggle-sidebar'): void
}>()

const toggleDarkMode = () => {
    toggleTheme()
}
</script>

<template>
    <header class="app-header">
        <div class="header-left">
            <Button
                icon="pi pi-bars"
                severity="secondary"
                text
                @click="emit('toggle-sidebar')"
            />
            <NuxtLink to="/" class="logo">
                <i class="pi pi-rss" />
                <span>RSS Impact</span>
            </NuxtLink>
        </div>

        <div class="header-right">
            <Button
                v-tooltip="isDark ? '切换到亮色模式' : '切换到暗色模式'"
                :icon="isDark ? 'pi pi-sun' : 'pi pi-moon'"
                severity="secondary"
                text
                @click="toggleDarkMode"
            />
        </div>
    </header>
</template>

<style scoped>
.app-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 1rem;
    height: 60px;
    background-color: var(--surface-color);
    border-bottom: 1px solid var(--border-color);
}

.header-left {
    display: flex;
    align-items: center;
    gap: 0.5rem;
}

.logo {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    font-size: 1.25rem;
    font-weight: 600;
    color: var(--text-color);
}

.logo:hover {
    color: var(--primary-color);
}

.header-right {
    display: flex;
    align-items: center;
    gap: 0.5rem;
}
</style>
