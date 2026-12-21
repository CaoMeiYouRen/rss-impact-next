<script setup lang="ts">
const { t } = useI18n()
const route = useRoute()
const sidebarCollapsed = ref(false)
const mobileNavOpen = ref(false)

watch(() => route.fullPath, () => {
    mobileNavOpen.value = false
})
</script>

<template>
    <div class="app-shell">
        <a
            href="#main-content"
            class="skip-link"
        >{{ t('common.skipToContent') }}</a>

        <LayoutAppHeader
            :sidebar-collapsed="sidebarCollapsed"
            @toggle-sidebar="sidebarCollapsed = !sidebarCollapsed"
            @open-nav="mobileNavOpen = true"
        />

        <div class="app-body">
            <LayoutAppSidebar
                class="app-sidebar-desktop"
                :collapsed="sidebarCollapsed"
            />
            <main
                id="main-content"
                class="app-content"
                tabindex="-1"
            >
                <slot />
            </main>
        </div>

        <CaomeiDrawer
            v-model:open="mobileNavOpen"
            position="left"
            size="sm"
            :title="t('nav.menu')"
        >
            <LayoutAppSidebar
                in-drawer
                @navigate="mobileNavOpen = false"
            />
        </CaomeiDrawer>

        <!-- 临时保留：供未重做的 PrimeVue 旧页面（feeds/categories/articles）使用，S1.4 随 PrimeVue 移除 -->
        <Toast />
        <ConfirmDialog />
    </div>
</template>

<style scoped>
.app-shell {
    display: flex;
    flex-direction: column;
    min-height: 100vh;
    min-height: 100dvh;
    background-color: var(--caomei-color-bg);
    color: var(--caomei-color-text);
}

.app-body {
    display: flex;
    flex: 1;
    min-height: 0;
}

.app-content {
    flex: 1;
    min-width: 0;
    padding: 1.5rem;
    background-color: var(--caomei-color-bg);
}

.app-content:focus {
    outline: none;
}

@media (width <= 1023px) {
    .app-sidebar-desktop {
        display: none;
    }
}

@media (width <= 640px) {
    .app-content {
        padding: 1rem;
    }
}
</style>
