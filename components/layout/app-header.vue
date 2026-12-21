<script setup lang="ts">
import { LogIn, LogOut, Menu, PanelLeftClose, PanelLeftOpen, Rss, User } from '@lucide/vue'
import { useAuth } from '~/composables/use-auth'
import { getAuthErrorKey } from '~/lib/auth-errors'

const props = withDefaults(defineProps<{
    sidebarCollapsed?: boolean
}>(), {
    sidebarCollapsed: false,
})

const emit = defineEmits<{
    (e: 'toggle-sidebar'): void
    (e: 'open-nav'): void
}>()

const { t } = useI18n()
const localePath = useLocalePath()
const { user, isAuthenticated, signOut } = useAuth()
const toast = useToast()
const confirmDialog = useConfirm()

const displayName = computed(() => user.value?.name?.trim() || user.value?.email || t('app.home.guest'))
const sidebarLabel = computed(() => (props.sidebarCollapsed ? t('nav.expandSidebar') : t('nav.collapseSidebar')))

const goLogin = (): void => {
    void navigateTo(localePath('/login'))
}

const handleLogout = async (): Promise<void> => {
    const confirmed = await confirmDialog.confirm({
        title: t('nav.logoutConfirmTitle'),
        description: t('nav.logoutConfirmDescription'),
        confirmLabel: t('nav.logout'),
        cancelLabel: t('common.cancel'),
        tone: 'danger',
    })
    if (!confirmed) {
        return
    }
    const result = await signOut()
    if (result.error) {
        toast.danger({
            title: t('auth.errors.title'),
            description: t(getAuthErrorKey(result.error)),
        })
        return
    }
    toast.success(t('nav.loggedOut'))
    await navigateTo(localePath('/login'))
}
</script>

<template>
    <header class="app-header">
        <div class="header-left">
            <div class="header-icon-mobile">
                <CaomeiButton
                    icon-only
                    variant="ghost"
                    :label="t('nav.openMenu')"
                    :tooltip="t('nav.openMenu')"
                    @click="emit('open-nav')"
                >
                    <template #icon>
                        <Menu aria-hidden="true" />
                    </template>
                </CaomeiButton>
            </div>

            <div class="header-icon-desktop">
                <CaomeiButton
                    icon-only
                    variant="ghost"
                    :label="sidebarLabel"
                    :tooltip="sidebarLabel"
                    @click="emit('toggle-sidebar')"
                >
                    <template #icon>
                        <component
                            :is="sidebarCollapsed ? PanelLeftOpen : PanelLeftClose"
                            aria-hidden="true"
                        />
                    </template>
                </CaomeiButton>
            </div>

            <NuxtLink
                :to="localePath('/')"
                class="brand"
                :aria-label="t('common.appName')"
            >
                <span
                    class="brand-mark"
                    aria-hidden="true"
                >
                    <Rss :size="18" />
                </span>
                <span class="brand-text">{{ t('common.appName') }}</span>
            </NuxtLink>
        </div>

        <div class="header-actions">
            <LayoutLanguageSwitcher />
            <LayoutThemeToggle />

            <template v-if="isAuthenticated">
                <span
                    class="user-chip"
                    :title="displayName"
                >
                    <User
                        :size="16"
                        aria-hidden="true"
                    />
                    <span class="user-name">{{ displayName }}</span>
                </span>
                <CaomeiButton
                    icon-only
                    variant="ghost"
                    :label="t('nav.logout')"
                    :tooltip="t('nav.logout')"
                    @click="handleLogout"
                >
                    <template #icon>
                        <LogOut aria-hidden="true" />
                    </template>
                </CaomeiButton>
            </template>
            <template v-else>
                <CaomeiButton
                    variant="primary"
                    size="sm"
                    @click="goLogin"
                >
                    <template #icon>
                        <LogIn aria-hidden="true" />
                    </template>
                    {{ t('nav.login') }}
                </CaomeiButton>
            </template>
        </div>
    </header>
</template>

<style scoped>
.app-header {
    position: sticky;
    top: 0;
    z-index: 100;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    min-height: 60px;
    padding: 0.5rem clamp(0.75rem, 2vw, 1.25rem);
    background-color: var(--caomei-color-bg-elevated);
    border-bottom: 1px solid var(--caomei-color-border);
}

.header-left {
    display: flex;
    align-items: center;
    gap: 0.375rem;
    min-width: 0;
}

.header-actions {
    display: flex;
    align-items: center;
    gap: 0.25rem;
    flex-shrink: 0;
}

.header-icon-desktop {
    display: inline-flex;
}

.header-icon-mobile {
    display: none;
}

.brand {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    margin-left: 0.25rem;
    color: var(--caomei-color-text);
    font-size: 1.0625rem;
    font-weight: 700;
    text-decoration: none;
    white-space: nowrap;
}

.brand:hover {
    color: var(--caomei-color-primary-text);
}

.brand-mark {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 32px;
    height: 32px;
    border-radius: var(--caomei-radius-md);
    background-color: var(--caomei-color-primary);
    color: var(--caomei-color-primary-foreground);
    flex-shrink: 0;
}

.user-chip {
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;
    max-width: 150px;
    padding: 0 0.25rem;
    color: var(--caomei-color-text-muted);
    font-size: var(--caomei-font-size-sm);
}

.user-name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

@media (width <= 1023px) {
    .header-icon-desktop {
        display: none;
    }

    .header-icon-mobile {
        display: inline-flex;
    }
}

@media (width <= 640px) {
    .brand-text {
        display: none;
    }

    .user-chip {
        max-width: 64px;
    }
}
</style>
