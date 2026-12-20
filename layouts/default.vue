<script setup lang="ts">
import { useAppTheme } from '~/composables/use-theme'

const { initTheme } = useAppTheme()
const sidebarCollapsed = ref(false)

// 初始化主题
onMounted(() => {
    initTheme()
})

const toggleSidebar = () => {
    sidebarCollapsed.value = !sidebarCollapsed.value
}
</script>

<template>
    <div class="layout-wrapper">
        <LayoutAppHeader @toggle-sidebar="toggleSidebar" />
        <div class="layout-main">
            <LayoutAppSidebar :collapsed="sidebarCollapsed" />
            <main class="layout-content">
                <slot />
            </main>
        </div>
        <Toast />
        <ConfirmDialog />
    </div>
</template>

<style scoped>
.layout-wrapper {
    display: flex;
    flex-direction: column;
    min-height: 100vh;
}

.layout-main {
    display: flex;
    flex: 1;
}

.layout-content {
    flex: 1;
    padding: 1.5rem;
    overflow-y: auto;
    background-color: var(--background-color);
}

@media (max-width: 768px) {
    .layout-content {
        padding: 1rem;
    }
}
</style>
