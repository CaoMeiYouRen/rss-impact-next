<script setup lang="ts">
defineProps<{
    collapsed?: boolean
}>()

const navItems = [
    { label: '首页', icon: 'pi pi-home', to: '/' },
    { label: '订阅源', icon: 'pi pi-rss', to: '/feeds' },
    { label: '文章', icon: 'pi pi-file-text', to: '/articles' },
    { label: 'Hooks', icon: 'pi pi-bolt', to: '/hooks' },
    { label: '设置', icon: 'pi pi-cog', to: '/settings' },
]
</script>

<template>
    <aside class="app-sidebar" :class="{collapsed}">
        <nav class="sidebar-nav">
            <NuxtLink
                v-for="item in navItems"
                :key="item.to"
                :to="item.to"
                class="nav-item"
            >
                <i :class="item.icon" />
                <span v-if="!collapsed" class="nav-label">{{ item.label }}</span>
            </NuxtLink>
        </nav>
    </aside>
</template>

<style scoped>
.app-sidebar {
    width: 240px;
    background-color: var(--surface-color);
    border-right: 1px solid var(--border-color);
    transition: width 0.3s ease;
    overflow: hidden;
}

.app-sidebar.collapsed {
    width: 60px;
}

.sidebar-nav {
    display: flex;
    flex-direction: column;
    padding: 1rem 0;
}

.nav-item {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding: 0.75rem 1rem;
    color: var(--text-color-secondary);
    transition: all 0.2s ease;
}

.nav-item:hover {
    background-color: var(--border-color);
    color: var(--text-color);
}

.nav-item.router-link-active {
    background-color: var(--primary-color);
    color: white;
}

.nav-label {
    white-space: nowrap;
}
</style>
