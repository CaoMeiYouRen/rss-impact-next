<script setup lang="ts">
import {
    ArrowUpRight,
    FileText,
    Folder,
    Rss,
    Sparkles,
    UserRound,
} from '@lucide/vue'
import { useAuth } from '~/composables/use-auth'

const { t } = useI18n()
const localePath = useLocalePath()
const { user, isAdmin } = useAuth()

const displayName = computed(() => user.value?.name?.trim() || user.value?.email || t('app.home.guest'))
const roleLabel = computed(() => (isAdmin.value ? t('app.home.roleAdmin') : t('app.home.roleUser')))

const quickLinks = computed(() => [
    {
        to: localePath('/feeds'),
        title: t('app.home.quickFeeds'),
        description: t('app.home.quickFeedsDesc'),
        icon: Rss,
    },
    {
        to: localePath('/categories'),
        title: t('app.home.quickCategories'),
        description: t('app.home.quickCategoriesDesc'),
        icon: Folder,
    },
    {
        to: localePath('/articles'),
        title: t('app.home.quickArticles'),
        description: t('app.home.quickArticlesDesc'),
        icon: FileText,
    },
])

useHead(() => ({
    title: `${t('app.home.title')} - ${t('app.title')}`,
}))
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
        </header>

        <div class="home-grid">
            <CaomeiCard
                as="section"
                class="home-card"
            >
                <template #title>
                    <h2 class="card-heading">
                        <UserRound
                            :size="20"
                            aria-hidden="true"
                        />
                        {{ t('app.home.currentUser') }}
                    </h2>
                </template>
                <dl class="user-meta">
                    <div>
                        <dt>{{ t('auth.register.nameLabel') }}</dt>
                        <dd>{{ displayName }}</dd>
                    </div>
                    <div>
                        <dt>{{ t('app.home.email') }}</dt>
                        <dd>{{ user?.email ?? '—' }}</dd>
                    </div>
                    <div>
                        <dt>{{ t('app.home.role') }}</dt>
                        <dd>{{ roleLabel }}</dd>
                    </div>
                </dl>
            </CaomeiCard>

            <CaomeiCard
                as="section"
                class="home-card home-card--coming"
            >
                <template #title>
                    <h2 class="card-heading">
                        <Sparkles
                            :size="20"
                            aria-hidden="true"
                        />
                        {{ t('app.home.comingSoonTitle') }}
                    </h2>
                </template>
                <p class="coming-desc">
                    {{ t('app.home.comingSoonDesc') }}
                </p>
            </CaomeiCard>
        </div>

        <section
            class="quick-section"
            aria-labelledby="quick-links-title"
        >
            <h2 id="quick-links-title">
                {{ t('app.home.quickLinks') }}
            </h2>
            <div class="quick-grid">
                <NuxtLink
                    v-for="item in quickLinks"
                    :key="item.to"
                    :to="item.to"
                    class="quick-link"
                    data-testid="quick-link"
                >
                    <span
                        class="quick-icon"
                        aria-hidden="true"
                    >
                        <component
                            :is="item.icon"
                            :size="22"
                        />
                    </span>
                    <span class="quick-body">
                        <span class="quick-title">{{ item.title }}</span>
                        <span class="quick-desc">{{ item.description }}</span>
                    </span>
                    <ArrowUpRight
                        class="quick-arrow"
                        :size="18"
                        aria-hidden="true"
                    />
                </NuxtLink>
            </div>
        </section>
    </div>
</template>

<style scoped>
.home-page {
    display: flex;
    flex-direction: column;
    gap: 1.75rem;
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

.home-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 1rem;
}

.home-card {
    height: 100%;
}

.card-heading {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin: 0;
    font-size: 1.0625rem;
    font-weight: 600;
    line-height: 1.35;
}

.user-meta {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    margin: 0;
}

.user-meta > div {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.5rem;
}

.user-meta dt {
    min-width: 4.5rem;
    color: var(--caomei-color-text-muted);
    font-size: var(--caomei-font-size-sm);
}

.user-meta dd {
    margin: 0;
    overflow-wrap: anywhere;
    font-size: var(--caomei-font-size-md);
    font-weight: 500;
}

.coming-desc {
    margin: 0;
    color: var(--caomei-color-text-muted);
    font-size: var(--caomei-font-size-md);
    line-height: 1.6;
}

.quick-section {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
}

.quick-section h2 {
    margin: 0;
    font-size: 1.125rem;
    font-weight: 600;
}

.quick-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0.75rem;
}

.quick-link {
    display: flex;
    align-items: flex-start;
    gap: 0.75rem;
    padding: 1rem;
    background-color: var(--caomei-color-bg-elevated);
    border: 1px solid var(--caomei-color-border);
    border-radius: var(--caomei-radius-lg);
    color: var(--caomei-color-text);
    text-decoration: none;
    transition: border-color 0.15s ease, transform 0.15s ease;
}

.quick-link:hover {
    border-color: var(--caomei-color-primary);
    color: var(--caomei-color-text);
    transform: translateY(-1px);
}

.quick-icon {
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

.quick-body {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 0.25rem;
    min-width: 0;
}

.quick-title {
    font-size: var(--caomei-font-size-md);
    font-weight: 600;
}

.quick-desc {
    color: var(--caomei-color-text-muted);
    font-size: var(--caomei-font-size-sm);
    line-height: 1.5;
}

.quick-arrow {
    flex-shrink: 0;
    color: var(--caomei-color-text-muted);
}

@media (width <= 860px) {
    .home-grid,
    .quick-grid {
        grid-template-columns: minmax(0, 1fr);
    }
}

@media (prefers-reduced-motion: reduce) {
    .quick-link {
        transition: none;
    }
}
</style>
