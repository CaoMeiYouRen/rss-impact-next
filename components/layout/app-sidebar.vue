<script setup lang="ts">
import type { Component } from 'vue'
import { ChartColumn, Database, FileText, Folder, Globe, Home, Info, Link as LinkIcon, Rss, ScrollText, Server, UserRound, Users, Webhook } from '@lucide/vue'
import { stripLocalePrefix } from '~/i18n/config/locale-registry'
import { useAuth } from '~/composables/use-auth'

interface NavItem {
    to: string
    labelKey: string
    icon: Component
}

const props = withDefaults(defineProps<{
    collapsed?: boolean
    inDrawer?: boolean
}>(), {
    collapsed: false,
    inDrawer: false,
})

const emit = defineEmits<{
    (e: 'navigate'): void
}>()

const { t } = useI18n()
const localePath = useLocalePath()
const route = useRoute()
const { isAdmin } = useAuth()

const navItems: NavItem[] = [
    { to: '/', labelKey: 'nav.home', icon: Home },
    { to: '/feeds', labelKey: 'nav.feeds', icon: Rss },
    { to: '/categories', labelKey: 'nav.categories', icon: Folder },
    { to: '/articles', labelKey: 'nav.articles', icon: FileText },
    { to: '/hooks', labelKey: 'nav.hooks', icon: Webhook },
    { to: '/custom-queries', labelKey: 'nav.customQueries', icon: LinkIcon },
    { to: '/resources', labelKey: 'nav.resources', icon: Database },
    { to: '/hook-logs', labelKey: 'nav.hookLogs', icon: ScrollText },
    { to: '/proxy-configs', labelKey: 'workbench.proxy', icon: Globe },
    { to: '/personal', labelKey: 'workbench.personal', icon: UserRound },
    { to: '/about', labelKey: 'nav.about', icon: Info },
]

const adminItems: NavItem[] = [
    { to: '/admin/users', labelKey: 'nav.adminUsers', icon: Users },
    { to: '/admin/system', labelKey: 'nav.adminSystem', icon: Server },
    { to: '/admin/daily-count', labelKey: 'nav.adminDailyCount', icon: ChartColumn },
]

const businessPath = computed(() => {
    const pathname = stripLocalePrefix(route.path).replace(/\/+$/u, '')
    return pathname || '/'
})

const isActive = (to: string): boolean => {
    if (to === '/') {
        return businessPath.value === '/'
    }
    return businessPath.value === to || businessPath.value.startsWith(`${to}/`)
}

const hideLabels = computed(() => props.collapsed && !props.inDrawer)
</script>

<template>
    <aside
        class="app-sidebar"
        :class="{'app-sidebar--collapsed': hideLabels, 'app-sidebar--drawer': inDrawer}"
    >
        <nav
            class="sidebar-nav"
            :aria-label="t('nav.menu')"
        >
            <NuxtLink
                v-for="item in navItems"
                :key="item.to"
                :to="localePath(item.to)"
                class="nav-item"
                :class="{'nav-item--active': isActive(item.to)}"
                :aria-current="isActive(item.to) ? 'page' : undefined"
                @click="emit('navigate')"
            >
                <component
                    :is="item.icon"
                    class="nav-icon"
                    :size="20"
                    aria-hidden="true"
                />
                <span
                    class="nav-label"
                    :class="{'sr-only': hideLabels}"
                >{{ t(item.labelKey) }}</span>
            </NuxtLink>
        </nav>

        <div
            v-if="isAdmin"
            class="sidebar-group"
        >
            <h2
                class="sidebar-group-title"
                :class="{'sr-only': hideLabels}"
            >
                {{ t('nav.adminTitle') }}
            </h2>
            <NuxtLink
                v-for="item in adminItems"
                :key="item.to"
                :to="localePath(item.to)"
                class="nav-item"
                :class="{'nav-item--active': isActive(item.to)}"
                :aria-current="isActive(item.to) ? 'page' : undefined"
                @click="emit('navigate')"
            >
                <component
                    :is="item.icon"
                    class="nav-icon"
                    :size="20"
                    aria-hidden="true"
                />
                <span
                    class="nav-label"
                    :class="{'sr-only': hideLabels}"
                >{{ t(item.labelKey) }}</span>
            </NuxtLink>
        </div>
    </aside>
</template>

<style scoped>
.app-sidebar {
    display: flex;
    flex-direction: column;
    gap: 1rem;
    width: 240px;
    flex-shrink: 0;
    padding: 1rem 0.75rem;
    background-color: var(--caomei-color-bg-elevated);
    border-right: 1px solid var(--caomei-color-border);
    transition: width 0.2s ease;
}

.app-sidebar--collapsed {
    width: 68px;
}

.app-sidebar--drawer {
    width: 100%;
    height: 100%;
    border-right: 0;
    background-color: transparent;
}

.sidebar-nav {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
}

.nav-item {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    min-height: 44px;
    padding: 0.5rem 0.75rem;
    border-radius: var(--caomei-radius-md);
    color: var(--caomei-color-text-muted);
    font-size: var(--caomei-font-size-md);
    font-weight: 500;
    text-decoration: none;
    transition: background-color 0.15s ease, color 0.15s ease;
}

.nav-item:hover {
    background-color: var(--caomei-color-bg-hover);
    color: var(--caomei-color-text);
}

.nav-item--active {
    background-color: var(--caomei-color-bg-selected);
    color: var(--caomei-color-primary-text);
}

.nav-item--disabled {
    cursor: not-allowed;
    opacity: 0.65;
}

.nav-icon {
    flex-shrink: 0;
}

.nav-label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.nav-soon {
    margin-left: auto;
    font-size: var(--caomei-font-size-sm);
    color: var(--caomei-color-text-muted);
}

.sidebar-group {
    margin-top: auto;
    padding-top: 1rem;
    border-top: 1px solid var(--caomei-color-border);
}

.sidebar-group-title {
    padding: 0 0.75rem 0.5rem;
    font-size: var(--caomei-font-size-sm);
    font-weight: 600;
    color: var(--caomei-color-text-muted);
    text-transform: uppercase;
    letter-spacing: 0.04em;
}

@media (prefers-reduced-motion: reduce) {
    .app-sidebar,
    .nav-item {
        transition: none;
    }
}
</style>
