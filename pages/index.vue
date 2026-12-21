<script setup lang="ts">
import { ArrowUpRight, FileText, Folder, Globe, Rss, UserRound } from '@lucide/vue'
import { useAuth } from '~/composables/use-auth'

interface ApiEnvelope<T> {
    code: number
    message: string
    data: T
}

interface Paginated<T> {
    items: T[]
    total: number
    page: number
    limit: number
}

interface ArticleSummary {
    id: string
    title?: string | null
    pubDate?: string | null
    isRead?: boolean
    feedId?: string | null
}

const { t } = useI18n()
const localePath = useLocalePath()
const { user, isAdmin } = useAuth()
const requestFetch = useRequestFetch()

const displayName = computed(() => user.value?.name?.trim() || user.value?.email || t('app.home.guest'))
const roleLabel = computed(() => (isAdmin.value ? t('app.home.roleAdmin') : t('app.home.roleUser')))

interface DashboardData {
    feedsTotal: number
    categoriesCount: number
    articlesTotal: number
    unreadTotal: number
    recent: ArticleSummary[]
}

const emptyDashboard = (): DashboardData => ({
    feedsTotal: 0,
    categoriesCount: 0,
    articlesTotal: 0,
    unreadTotal: 0,
    recent: [],
})

const { data: dashboard, pending, error, refresh } = await useAsyncData(
    // key 按用户隔离，避免切换账号复用上一用户缓存
    () => `workbench-stats:${user.value?.id ?? 'anonymous'}`,
    async (): Promise<DashboardData> => {
        if (!user.value) {
            return emptyDashboard()
        }
        const [feeds, categories, articles, unread] = await Promise.all([
            requestFetch<ApiEnvelope<Paginated<unknown>>>('/api/feeds', { query: { page: 1, limit: 1 } }),
            requestFetch<ApiEnvelope<unknown[]>>('/api/categories'),
            requestFetch<ApiEnvelope<Paginated<ArticleSummary>>>('/api/articles', { query: { page: 1, limit: 5 } }),
            requestFetch<ApiEnvelope<Paginated<ArticleSummary>>>('/api/articles', { query: { page: 1, limit: 1, isRead: 'false' } }),
        ])
        return {
            feedsTotal: feeds.data.total,
            categoriesCount: categories.data.length,
            articlesTotal: articles.data.total,
            unreadTotal: unread.data.total,
            recent: articles.data.items,
        }
    },
    { watch: [() => user.value?.id] },
)

// 客户端挂载后刷新一次，避免回访时看到旧统计（hydration 阶段仍复用 SSR payload）
onMounted(() => {
    if (user.value) {
        void refresh()
    }
})

const stats = computed(() => [
    { label: t('workbench.feeds'), value: dashboard.value?.feedsTotal ?? 0, to: localePath('/feeds'), icon: Rss },
    { label: t('workbench.categories'), value: dashboard.value?.categoriesCount ?? 0, to: localePath('/categories'), icon: Folder },
    { label: t('workbench.articles'), value: dashboard.value?.articlesTotal ?? 0, to: localePath('/articles'), icon: FileText },
    { label: t('workbench.unread'), value: dashboard.value?.unreadTotal ?? 0, to: localePath('/articles'), icon: FileText },
])

const quickLinks = computed(() => [
    { to: localePath('/feeds'), label: t('workbench.manageFeeds'), icon: Rss },
    { to: localePath('/articles'), label: t('workbench.viewAll'), icon: FileText },
    { to: localePath('/proxy-configs'), label: t('workbench.proxy'), icon: Globe },
    { to: localePath('/personal'), label: t('workbench.personal'), icon: UserRound },
])

function formatDate(value?: string | null): string {
    if (!value) {
        return '—'
    }
    const date = new Date(value)
    return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString()
}

useHead(() => ({ title: `${t('app.home.title')} - ${t('app.title')}` }))
</script>

<template>
    <div class="home-page">
        <header class="home-header">
            <p class="home-eyebrow">
                {{ t('app.home.title') }}
            </p>
            <h1>{{ t('app.home.welcome', {name: displayName}) }}</h1>
            <p class="home-subtitle">
                {{ t('app.home.subtitle') }}
            </p>
            <div class="home-role">
                <CaomeiTag
                    :tone="isAdmin ? 'primary' : 'neutral'"
                    size="sm"
                >
                    {{ roleLabel }}
                </CaomeiTag>
            </div>
        </header>

        <CaomeiMessage
            v-if="error"
            tone="danger"
            role="alert"
            :title="t('workbench.loadFailed')"
            :description="t('workbench.loadFailed')"
        >
            <template #actions>
                <CaomeiButton
                    variant="secondary"
                    size="sm"
                    @click="refresh()"
                >
                    {{ t('actions.retry') }}
                </CaomeiButton>
            </template>
        </CaomeiMessage>

        <div v-if="pending" class="stats-grid">
            <CaomeiSkeleton
                v-for="index in 4"
                :key="index"
                variant="rectangular"
                :height="96"
            />
        </div>
        <section
            v-else
            class="stats-grid"
            :aria-label="t('workbench.statsTitle')"
        >
            <CaomeiCard
                v-for="stat in stats"
                :key="stat.label"
                class="stat-card"
            >
                <div class="stat-row">
                    <span class="stat-icon" aria-hidden="true"><component :is="stat.icon" :size="20" /></span>
                    <div>
                        <p class="stat-value">
                            {{ stat.value }}
                        </p>
                        <p class="stat-label">
                            {{ stat.label }}
                        </p>
                    </div>
                </div>
            </CaomeiCard>
        </section>

        <div class="home-grid">
            <CaomeiCard as="section" :title="t('workbench.recentArticles')">
                <CaomeiEmpty v-if="!dashboard?.recent.length" :title="t('workbench.noRecent')" />
                <ul v-else class="recent-list">
                    <li v-for="article in dashboard.recent" :key="article.id">
                        <NuxtLink :to="localePath('/articles')" class="recent-item">
                            <span class="recent-title" :class="{unread: !article.isRead}">{{ article.title || t('articles.noTitle') }}</span>
                            <span class="recent-date">{{ formatDate(article.pubDate) }}</span>
                        </NuxtLink>
                    </li>
                </ul>
            </CaomeiCard>

            <CaomeiCard as="section" :title="t('app.home.quickLinks')">
                <div class="quick-grid">
                    <NuxtLink
                        v-for="item in quickLinks"
                        :key="item.to"
                        :to="item.to"
                        class="quick-link"
                        data-testid="quick-link"
                    >
                        <component
                            :is="item.icon"
                            :size="20"
                            aria-hidden="true"
                        />
                        <span>{{ item.label }}</span>
                        <ArrowUpRight
                            class="quick-arrow"
                            :size="16"
                            aria-hidden="true"
                        />
                    </NuxtLink>
                </div>
            </CaomeiCard>
        </div>
    </div>
</template>

<style scoped>
.home-page {
    display: flex;
    flex-direction: column;
    gap: 1.5rem;
    width: 100%;
    max-width: 1040px;
    margin: 0 auto;
}

.home-header {
    display: flex;
    flex-direction: column;
    gap: 0.375rem;
}

.home-eyebrow {
    margin: 0;
    color: var(--caomei-color-primary-text);
    font-size: var(--caomei-font-size-sm);
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
}

.home-header h1 {
    margin: 0;
    font-size: clamp(1.5rem, 3vw, 2rem);
    font-weight: 700;
    line-height: 1.25;
}

.home-subtitle {
    margin: 0;
    color: var(--caomei-color-text-muted);
    font-size: var(--caomei-font-size-lg);
    line-height: 1.5;
}

.home-role {
    margin-top: 0.25rem;
}

.stats-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 0.75rem;
}

.stat-card {
    height: 100%;
}

.stat-row {
    display: flex;
    align-items: center;
    gap: 0.75rem;
}

.stat-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 40px;
    height: 40px;
    flex-shrink: 0;
    border-radius: var(--caomei-radius-md);
    background-color: var(--caomei-color-bg-selected);
    color: var(--caomei-color-primary-text);
}

.stat-value {
    margin: 0;
    font-size: 1.5rem;
    font-weight: 700;
    line-height: 1.2;
}

.stat-label {
    margin: 0;
    color: var(--caomei-color-text-muted);
    font-size: var(--caomei-font-size-sm);
}

.home-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 1rem;
}

.recent-list {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    margin: 0;
    padding: 0;
    list-style: none;
}

.recent-item {
    display: flex;
    flex-direction: column;
    gap: 0.125rem;
    padding: 0.5rem;
    border-radius: var(--caomei-radius-md);
    color: var(--caomei-color-text);
    text-decoration: none;
}

.recent-item:hover {
    background-color: var(--caomei-color-bg-hover);
    color: var(--caomei-color-text);
}

.recent-title {
    overflow-wrap: anywhere;
}

.recent-title.unread {
    font-weight: 600;
}

.recent-date {
    color: var(--caomei-color-text-muted);
    font-size: var(--caomei-font-size-sm);
}

.quick-grid {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 0.5rem;
}

.quick-link {
    display: flex;
    align-items: center;
    gap: 0.625rem;
    min-height: 44px;
    padding: 0.5rem 0.75rem;
    border: 1px solid var(--caomei-color-border);
    border-radius: var(--caomei-radius-md);
    color: var(--caomei-color-text);
    text-decoration: none;
}

.quick-link:hover {
    border-color: var(--caomei-color-primary);
    color: var(--caomei-color-text);
}

.quick-arrow {
    margin-left: auto;
    color: var(--caomei-color-text-muted);
}

@media (width <= 860px) {
    .stats-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .home-grid {
        grid-template-columns: minmax(0, 1fr);
    }
}

@media (width <= 480px) {
    .stats-grid {
        grid-template-columns: minmax(0, 1fr);
    }
}
</style>
