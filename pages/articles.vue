<script setup lang="ts">
import { BookOpen, Check, ExternalLink, Search, Trash2, X } from '@lucide/vue'
import type { DataTableColumn } from 'caomei-ui'

interface ArticleItem {
    id: string
    title?: string | null
    link?: string | null
    guid: string
    feedId?: string | null
    contentSnippet?: string | null
    summary?: string | null
    pubDate?: string | null
    author?: string | null
    categories?: string[] | null
    isRead?: boolean
    createdAt: string
}

interface ArticleDetail extends ArticleItem {
    content?: string | null
}

interface FeedItem {
    id: string
    title: string
}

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

const { t, locale } = useI18n()
const toast = useToast()
const confirmDialog = useConfirm()

const articles = ref<ArticleItem[]>([])
const feeds = ref<FeedItem[]>([])
const total = ref(0)
const page = ref(1)
const limit = ref(20)
const loading = ref(false)
const loadError = ref('')
const selected = ref<ArticleItem[]>([])

const filterFeedId = ref('')
const filterIsRead = ref('')
const filterKeyword = ref('')

const detailOpen = ref(false)
const detailLoading = ref(false)
const readingArticle = ref<ArticleDetail | null>(null)

const columns = computed<DataTableColumn<ArticleItem>[]>(() => [
    { key: 'title', header: t('articles.titleColumn') },
    { key: 'feed', header: t('articles.feed') },
    { key: 'author', header: t('articles.author') },
    { key: 'pubDate', header: t('articles.publishedAt') },
    { key: 'status', header: t('articles.status'), width: '84px' },
    { key: 'actions', header: '', width: '136px', align: 'right' },
])

const feedFilterOptions = computed(() => [
    { label: t('articles.allFeeds'), value: '' },
    ...feeds.value.map((feed) => ({ label: feed.title, value: feed.id })),
])
const statusFilterOptions = computed(() => [
    { label: t('articles.allStatus'), value: '' },
    { label: t('status.read'), value: 'true' },
    { label: t('status.unread'), value: 'false' },
])
const selectedIds = computed(() => new Set(selected.value.map((item) => item.id)))

function feedTitle(feedId?: string | null): string {
    if (!feedId) {
        return '—'
    }
    return feeds.value.find((feed) => feed.id === feedId)?.title || '—'
}

function formatDate(value?: string | null): string {
    if (!value) {
        return '—'
    }
    const date = new Date(value)
    return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString(locale.value)
}

function safeExternalLink(link?: string | null): string | undefined {
    return link && /^https?:\/\//i.test(link) ? link : undefined
}

async function loadArticles(): Promise<void> {
    loading.value = true
    loadError.value = ''
    try {
        const query: Record<string, string | number> = { page: page.value, limit: limit.value }
        if (filterFeedId.value) {
            query.feedId = filterFeedId.value
        }
        if (filterIsRead.value !== '') {
            query.isRead = filterIsRead.value
        }
        if (filterKeyword.value.trim()) {
            query.keyword = filterKeyword.value.trim()
        }
        const res = await $fetch<ApiEnvelope<Paginated<ArticleItem>>>('/api/articles', { query })
        articles.value = res.data.items
        total.value = res.data.total
        selected.value = []
    } catch {
        loadError.value = t('articles.loadFailed')
    } finally {
        loading.value = false
    }
}

async function loadFeeds(): Promise<void> {
    try {
        const res = await $fetch<ApiEnvelope<Paginated<FeedItem>>>('/api/feeds', { query: { limit: 100 } })
        feeds.value = res.data.items
    } catch {
        feeds.value = []
    }
}

function applyFilters(): void {
    page.value = 1
    void loadArticles()
}

function onPageChange(next: number): void {
    page.value = next
    void loadArticles()
}

async function openDetail(article: ArticleItem): Promise<void> {
    readingArticle.value = { ...article }
    detailOpen.value = true
    detailLoading.value = true
    try {
        const res = await $fetch<ApiEnvelope<ArticleDetail>>(`/api/articles/${article.id}`)
        readingArticle.value = res.data
        if (!article.isRead) {
            await $fetch(`/api/articles/${article.id}/read`, { method: 'PUT', body: { isRead: true } })
            article.isRead = true
            readingArticle.value = { ...readingArticle.value, isRead: true }
        }
    } catch {
        toast.danger({ title: t('articles.loadDetailFailed') })
    } finally {
        detailLoading.value = false
    }
}

async function toggleRead(article: ArticleItem): Promise<void> {
    const next = !article.isRead
    try {
        await $fetch(`/api/articles/${article.id}/read`, { method: 'PUT', body: { isRead: next } })
        article.isRead = next
    } catch {
        toast.danger({ title: t('articles.updateFailed') })
    }
}

async function batchMarkRead(isRead: boolean): Promise<void> {
    const ids = selected.value.map((article) => article.id)
    if (!ids.length) {
        return
    }
    try {
        const res = await $fetch<ApiEnvelope<{ updatedCount: number }>>('/api/articles/read', {
            method: 'PUT',
            body: { ids, isRead },
        })
        toast.success(t('articles.batchUpdated', { count: res.data.updatedCount }))
        await loadArticles()
    } catch {
        toast.danger({ title: t('articles.updateFailed') })
    }
}

async function deleteArticle(article: ArticleItem): Promise<void> {
    const confirmed = await confirmDialog.confirm({
        title: t('articles.deleteTitle'),
        description: t('articles.deleteDesc'),
        confirmLabel: t('actions.delete'),
        cancelLabel: t('actions.cancel'),
        tone: 'danger',
    })
    if (!confirmed) {
        return
    }
    try {
        await $fetch(`/api/articles/${article.id}`, { method: 'DELETE' })
        toast.success(t('articles.deleteSuccess'))
        if (articles.value.length === 1 && page.value > 1) {
            page.value -= 1
        }
        await loadArticles()
    } catch {
        toast.danger({ title: t('articles.updateFailed') })
    }
}

function toggleSelectCard(article: ArticleItem, checked: boolean): void {
    if (checked) {
        if (!selectedIds.value.has(article.id)) {
            selected.value = [...selected.value, article]
        }
    } else {
        selected.value = selected.value.filter((item) => item.id !== article.id)
    }
}

useHead(() => ({ title: `${t('articles.title')} - ${t('app.title')}` }))
onMounted(() => {
    void loadArticles()
    void loadFeeds()
})
</script>

<template>
    <div class="page">
        <header class="page-heading">
            <div>
                <h1>{{ t('articles.title') }}</h1>
                <p>{{ t('articles.subtitle') }}</p>
            </div>
            <div class="heading-actions">
                <CaomeiButton
                    variant="secondary"
                    :disabled="selected.length === 0"
                    @click="batchMarkRead(true)"
                >
                    <template #icon>
                        <Check aria-hidden="true" />
                    </template>
                    {{ t('articles.markRead') }}
                </CaomeiButton>
                <CaomeiButton
                    variant="secondary"
                    :disabled="selected.length === 0"
                    @click="batchMarkRead(false)"
                >
                    <template #icon>
                        <X aria-hidden="true" />
                    </template>
                    {{ t('articles.markUnread') }}
                </CaomeiButton>
            </div>
        </header>

        <div class="filters">
            <CaomeiSelect
                v-model="filterFeedId"
                :options="feedFilterOptions"
                option-label="label"
                option-value="value"
                allow-empty-value
                :label="t('articles.feed')"
                class="filter-select"
                @update:model-value="applyFilters"
            />
            <CaomeiSelect
                v-model="filterIsRead"
                :options="statusFilterOptions"
                option-label="label"
                option-value="value"
                allow-empty-value
                :label="t('articles.status')"
                class="filter-select"
                @update:model-value="applyFilters"
            />
            <CaomeiInput
                v-model="filterKeyword"
                :placeholder="t('articles.searchPlaceholder')"
                :aria-label="t('articles.searchPlaceholder')"
                class="filter-input"
                @enter="applyFilters"
            />
            <CaomeiButton variant="primary" @click="applyFilters">
                <template #icon>
                    <Search aria-hidden="true" />
                </template>
                {{ t('actions.search') }}
            </CaomeiButton>
        </div>

        <CaomeiMessage
            v-if="loadError"
            tone="danger"
            role="alert"
            :title="t('articles.loadFailed')"
            :description="loadError"
        >
            <template #actions>
                <CaomeiButton
                    variant="secondary"
                    size="sm"
                    @click="loadArticles"
                >
                    {{ t('actions.retry') }}
                </CaomeiButton>
            </template>
        </CaomeiMessage>

        <div class="desktop-table">
            <CaomeiDataTable
                v-model:selection="selected"
                :data="articles"
                :columns="columns"
                row-key="id"
                :loading="loading"
                lazy
                :total-records="total"
                :page="page"
                :rows="limit"
                paginator
                selection-mode="multiple"
                :select-all-label="t('articles.selectAll')"
                :empty-text="t('articles.empty')"
                :caption="t('articles.title')"
                striped
                @update:page="onPageChange"
            >
                <template #cell-title="{row}">
                    <button
                        type="button"
                        class="title-button"
                        :class="{unread: !row.isRead}"
                        @click="openDetail(row)"
                    >
                        <span
                            class="dot"
                            :class="{unread: !row.isRead}"
                            aria-hidden="true"
                        />
                        <span>{{ row.title || t('articles.noTitle') }}</span>
                    </button>
                </template>
                <template #cell-feed="{row}">
                    <span class="muted">{{ feedTitle(row.feedId) }}</span>
                </template>
                <template #cell-author="{row}">
                    <span class="muted">{{ row.author || '—' }}</span>
                </template>
                <template #cell-pubDate="{row}">
                    <span class="muted">{{ formatDate(row.pubDate) }}</span>
                </template>
                <template #cell-status="{row}">
                    <CaomeiTag :tone="row.isRead ? 'neutral' : 'primary'" size="sm">
                        {{ row.isRead ? t('status.read') : t('status.unread') }}
                    </CaomeiTag>
                </template>
                <template #cell-actions="{row}">
                    <div class="row-actions">
                        <CaomeiButton
                            icon-only
                            variant="ghost"
                            :label="t('articles.readDetail')"
                            :tooltip="t('articles.readDetail')"
                            @click="openDetail(row)"
                        >
                            <template #icon>
                                <BookOpen aria-hidden="true" />
                            </template>
                        </CaomeiButton>
                        <CaomeiButton
                            icon-only
                            variant="ghost"
                            :label="t('articles.toggleRead')"
                            :tooltip="t('articles.toggleRead')"
                            @click="toggleRead(row)"
                        >
                            <template #icon>
                                <component :is="row.isRead ? X : Check" aria-hidden="true" />
                            </template>
                        </CaomeiButton>
                        <CaomeiButton
                            icon-only
                            variant="ghost"
                            tone="danger"
                            :label="t('actions.delete')"
                            :tooltip="t('actions.delete')"
                            @click="deleteArticle(row)"
                        >
                            <template #icon>
                                <Trash2 aria-hidden="true" />
                            </template>
                        </CaomeiButton>
                    </div>
                </template>
            </CaomeiDataTable>
        </div>

        <div class="mobile-cards">
            <CaomeiSkeleton
                v-if="loading"
                variant="rectangular"
                :height="120"
            />
            <CaomeiEmpty v-else-if="articles.length === 0" :title="t('articles.empty')" />
            <article
                v-for="row in articles"
                v-else
                :key="row.id"
                class="article-card"
            >
                <div class="card-head">
                    <label class="select-label">
                        <input
                            type="checkbox"
                            :checked="selectedIds.has(row.id)"
                            :aria-label="t('articles.selectArticle')"
                            @change="toggleSelectCard(row, ($event.target as HTMLInputElement).checked)"
                        >
                    </label>
                    <button
                        type="button"
                        class="title-button"
                        :class="{unread: !row.isRead}"
                        @click="openDetail(row)"
                    >
                        <span
                            class="dot"
                            :class="{unread: !row.isRead}"
                            aria-hidden="true"
                        />
                        <span>{{ row.title || t('articles.noTitle') }}</span>
                    </button>
                </div>
                <div class="card-meta">
                    <CaomeiTag :tone="row.isRead ? 'neutral' : 'primary'" size="sm">
                        {{ row.isRead ? t('status.read') : t('status.unread') }}
                    </CaomeiTag>
                    <span class="muted">{{ feedTitle(row.feedId) }} · {{ formatDate(row.pubDate) }}</span>
                </div>
                <div class="card-actions">
                    <CaomeiButton
                        variant="secondary"
                        size="sm"
                        @click="openDetail(row)"
                    >
                        <template #icon>
                            <BookOpen aria-hidden="true" />
                        </template>
                        {{ t('articles.readDetail') }}
                    </CaomeiButton>
                    <CaomeiButton
                        variant="secondary"
                        size="sm"
                        @click="toggleRead(row)"
                    >
                        {{ row.isRead ? t('articles.markUnread') : t('articles.markRead') }}
                    </CaomeiButton>
                    <CaomeiButton
                        variant="ghost"
                        tone="danger"
                        size="sm"
                        @click="deleteArticle(row)"
                    >
                        <template #icon>
                            <Trash2 aria-hidden="true" />
                        </template>
                        {{ t('actions.delete') }}
                    </CaomeiButton>
                </div>
            </article>
            <div v-if="total > limit" class="card-pagination">
                <CaomeiPaginator
                    :total="total"
                    :items-per-page="limit"
                    :page="page"
                    @update:page="onPageChange"
                />
            </div>
        </div>

        <CaomeiDialog
            v-model:open="detailOpen"
            :title="readingArticle?.title || t('articles.detailTitle')"
            size="lg"
            maximizable
        >
            <div v-if="detailLoading" class="detail-loading">
                <CaomeiProgressSpinner />
            </div>
            <div v-else-if="readingArticle" class="article-detail">
                <div class="detail-meta">
                    <span v-if="readingArticle.author">{{ t('articles.author') }}: {{ readingArticle.author }}</span>
                    <span>{{ t('articles.publishedAt') }}: {{ formatDate(readingArticle.pubDate) }}</span>
                    <a
                        v-if="safeExternalLink(readingArticle.link)"
                        :href="safeExternalLink(readingArticle.link)"
                        target="_blank"
                        rel="noopener noreferrer"
                        class="meta-link"
                    >
                        <ExternalLink :size="14" aria-hidden="true" />{{ t('articles.originalLink') }}
                    </a>
                </div>
                <!-- eslint-disable vue/no-v-html -- 正文已在文章详情 API 出口经 DOMPurify 清洗 -->
                <div
                    v-if="readingArticle.content"
                    class="article-content"
                    v-html="readingArticle.content"
                />
                <!-- eslint-enable vue/no-v-html -->
                <p v-else class="muted">
                    {{ t('articles.noContent') }}
                </p>
            </div>
        </CaomeiDialog>
    </div>
</template>

<style scoped>
.page {
    display: flex;
    flex-direction: column;
    gap: 1rem;
    max-width: 1200px;
    margin: 0 auto;
}

.page-heading {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 1rem;
    flex-wrap: wrap;
}

.page-heading h1 {
    margin: 0 0 0.25rem;
    font-size: clamp(1.5rem, 3vw, 1.9rem);
    line-height: 1.25;
}

.page-heading p {
    margin: 0;
    color: var(--caomei-color-text-muted);
    font-size: var(--caomei-font-size-md);
}

.heading-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
}

.filters {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
}

.filter-select {
    --caomei-select-max-width: 14rem;
    min-width: 0;
    flex: 0 1 14rem;
}

.filter-input {
    flex: 1 1 12rem;
    min-width: 0;
}

.title-button {
    display: inline-flex;
    align-items: flex-start;
    gap: 0.5rem;
    padding: 0;
    border: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
}

.title-button.unread {
    font-weight: 600;
}

.dot {
    width: 8px;
    height: 8px;
    margin-top: 0.4rem;
    border-radius: 50%;
    background-color: transparent;
    flex-shrink: 0;
}

.dot.unread {
    background-color: var(--caomei-color-primary);
}

.muted {
    color: var(--caomei-color-text-muted);
}

.row-actions {
    display: inline-flex;
    gap: 0.125rem;
}

.mobile-cards {
    display: none;
    flex-direction: column;
    gap: 0.75rem;
}

.article-card {
    display: flex;
    flex-direction: column;
    gap: 0.625rem;
    padding: 1rem;
    border: 1px solid var(--caomei-color-border);
    border-radius: var(--caomei-radius-lg);
    background-color: var(--caomei-color-bg-elevated);
}

.card-head {
    display: flex;
    align-items: flex-start;
    gap: 0.5rem;
}

.select-label input {
    width: 18px;
    height: 18px;
}

.card-meta {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.5rem;
    font-size: var(--caomei-font-size-sm);
}

.card-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
}

.card-pagination {
    display: flex;
    justify-content: center;
}

.detail-loading {
    display: flex;
    justify-content: center;
    padding: 2rem;
}

.detail-meta {
    display: flex;
    flex-wrap: wrap;
    gap: 0.75rem 1rem;
    margin-bottom: 1rem;
    color: var(--caomei-color-text-muted);
    font-size: var(--caomei-font-size-sm);
}

.meta-link {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    color: var(--caomei-color-primary-text);
}

.article-content {
    line-height: 1.75;
    overflow-wrap: anywhere;
}

.article-content :deep(img) {
    max-width: 100%;
}

.article-content :deep(pre) {
    overflow-x: auto;
    padding: 0.75rem;
    border-radius: 6px;
    background-color: var(--caomei-color-bg-elevated);
}

@media (width <= 767px) {
    .desktop-table {
        display: none;
    }

    .mobile-cards {
        display: flex;
    }
}
</style>
