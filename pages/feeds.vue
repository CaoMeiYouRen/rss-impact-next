<script setup lang="ts">
import { Download, Plus, RefreshCw, Upload } from '@lucide/vue'

interface FeedItem {
    id: string
    url: string
    title: string
    isEnabled: boolean
    isFullText: boolean
    cron: string
    categoryId?: string | null
    proxyConfigId?: string | null
    lastFetchedAt?: string | null
    lastErrorAt?: string | null
    lastErrorMessage?: string | null
}

interface CategoryItem {
    id: string
    name: string
}

interface ProxyItem {
    id: string
    name: string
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

const { t } = useI18n()
const toast = useToast()
const confirmDialog = useConfirm()

const feeds = ref<FeedItem[]>([])
const categories = ref<CategoryItem[]>([])
const proxies = ref<ProxyItem[]>([])
const total = ref(0)
const page = ref(1)
const limit = ref(10)
const filterCategory = ref('')
const loading = ref(false)
const loadError = ref('')
const refreshingId = ref('')

const formOpen = ref(false)
const formMode = ref<'create' | 'edit'>('create')
const editingFeed = ref<FeedItem | null>(null)
const importOpen = ref(false)

const categoryFilterOptions = computed(() => [
    { label: t('feeds.allCategories'), value: '' },
    ...categories.value.map((item) => ({ label: item.name, value: item.id })),
])

async function loadFeeds(): Promise<void> {
    loading.value = true
    loadError.value = ''
    try {
        const query: Record<string, string | number> = { page: page.value, limit: limit.value }
        if (filterCategory.value) {
            query.categoryId = filterCategory.value
        }
        const res = await $fetch<ApiEnvelope<Paginated<FeedItem>>>('/api/feeds', { query })
        feeds.value = res.data.items
        total.value = res.data.total
    } catch {
        loadError.value = t('feeds.loadFailed')
    } finally {
        loading.value = false
    }
}

async function loadMeta(): Promise<void> {
    try {
        const [categoryRes, proxyRes] = await Promise.all([
            $fetch<ApiEnvelope<CategoryItem[]>>('/api/categories'),
            $fetch<ApiEnvelope<ProxyItem[]>>('/api/proxy-configs'),
        ])
        categories.value = categoryRes.data
        proxies.value = proxyRes.data
    } catch {
        categories.value = []
        proxies.value = []
    }
}

function openCreate(): void {
    formMode.value = 'create'
    editingFeed.value = null
    formOpen.value = true
}

function openEdit(feed: FeedItem): void {
    formMode.value = 'edit'
    editingFeed.value = feed
    formOpen.value = true
}

function onFilterChange(): void {
    page.value = 1
    void loadFeeds()
}

async function onToggle(feed: FeedItem, enabled: boolean): Promise<void> {
    const previous = feed.isEnabled
    feed.isEnabled = enabled
    try {
        await $fetch(`/api/feeds/${feed.id}`, { method: 'PUT', body: { isEnabled: enabled } })
        toast.success(t('feeds.toggleSuccess'))
    } catch {
        feed.isEnabled = previous
        toast.danger({ title: t('feeds.toggleFailed') })
    }
}

async function onRefresh(feed: FeedItem): Promise<void> {
    refreshingId.value = feed.id
    try {
        const res = await $fetch<ApiEnvelope<{ newArticleCount: number, skippedCount: number }>>(
            `/api/feeds/${feed.id}/refresh`,
            { method: 'POST' },
        )
        toast.success(t('feeds.refreshSuccess', { added: res.data.newArticleCount, skipped: res.data.skippedCount }))
        await loadFeeds()
    } catch {
        toast.danger({ title: t('feeds.refreshFailed') })
    } finally {
        refreshingId.value = ''
    }
}

async function onDelete(feed: FeedItem): Promise<void> {
    const confirmed = await confirmDialog.confirm({
        title: t('feeds.deleteTitle'),
        description: t('feeds.deleteDesc'),
        confirmLabel: t('actions.delete'),
        cancelLabel: t('actions.cancel'),
        tone: 'danger',
    })
    if (!confirmed) {
        return
    }
    try {
        await $fetch(`/api/feeds/${feed.id}`, { method: 'DELETE' })
        toast.success(t('feeds.deleteSuccess'))
        if (feeds.value.length === 1 && page.value > 1) {
            page.value -= 1
        }
        await loadFeeds()
    } catch {
        toast.danger({ title: t('feeds.deleteFailed') })
    }
}

async function onSaved(): Promise<void> {
    await loadFeeds()
    await loadMeta()
}

async function exportOpml(): Promise<void> {
    const link = document.createElement('a')
    link.href = '/api/feeds/export'
    link.download = 'rss-impact-subscriptions.opml'
    document.body.appendChild(link)
    link.click()
    link.remove()
}

async function onImported(): Promise<void> {
    page.value = 1
    await loadFeeds()
    await loadMeta()
}

useHead(() => ({ title: `${t('feeds.title')} - ${t('app.title')}` }))

onMounted(() => {
    void loadFeeds()
    void loadMeta()
})
</script>

<template>
    <div class="feeds-page">
        <header class="page-heading">
            <div>
                <h1>{{ t('feeds.title') }}</h1>
                <p>{{ t('feeds.subtitle') }}</p>
            </div>
            <div class="heading-actions">
                <CaomeiButton variant="secondary" @click="exportOpml">
                    <template #icon>
                        <Download aria-hidden="true" />
                    </template>
                    {{ t('feeds.export') }}
                </CaomeiButton>
                <CaomeiButton variant="secondary" @click="importOpen = true">
                    <template #icon>
                        <Upload aria-hidden="true" />
                    </template>
                    {{ t('feeds.import') }}
                </CaomeiButton>
                <CaomeiButton variant="primary" @click="openCreate">
                    <template #icon>
                        <Plus aria-hidden="true" />
                    </template>
                    {{ t('feeds.add') }}
                </CaomeiButton>
            </div>
        </header>

        <FeedsFeedQuickAdd @created="onSaved" />

        <div class="toolbar">
            <CaomeiSelect
                v-model="filterCategory"
                :options="categoryFilterOptions"
                option-label="label"
                option-value="value"
                allow-empty-value
                :label="t('feeds.filterCategory')"
                :aria-label="t('feeds.filterCategory')"
                class="category-filter"
                @update:model-value="onFilterChange"
            />
            <CaomeiButton
                variant="ghost"
                :loading="loading"
                @click="loadFeeds"
            >
                <template #icon>
                    <RefreshCw aria-hidden="true" />
                </template>
                {{ t('actions.refresh') }}
            </CaomeiButton>
        </div>

        <CaomeiMessage
            v-if="loadError"
            tone="danger"
            role="alert"
            :title="t('feeds.loadFailed')"
            :description="loadError"
        >
            <template #actions>
                <CaomeiButton
                    variant="secondary"
                    size="sm"
                    @click="loadFeeds"
                >
                    {{ t('actions.retry') }}
                </CaomeiButton>
            </template>
        </CaomeiMessage>

        <FeedsFeedList
            :feeds="feeds"
            :categories="categories"
            :loading="loading"
            :refreshing-id="refreshingId"
            :total="total"
            :page="page"
            :rows="limit"
            @update:page="(next) => {
                page = next; loadFeeds()
            }"
            @edit="openEdit"
            @refresh="onRefresh"
            @delete="onDelete"
            @toggle="onToggle"
        />

        <FeedsFeedFormDrawer
            v-model:open="formOpen"
            :mode="formMode"
            :feed="editingFeed"
            :categories="categories"
            :proxies="proxies"
            @saved="onSaved"
        />
        <FeedsOpmlImportDialog v-model:open="importOpen" @imported="onImported" />
    </div>
</template>

<style scoped>
.feeds-page {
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

.toolbar {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    flex-wrap: wrap;
}

.category-filter {
    --caomei-select-max-width: 16rem;
}

@media (width <= 767px) {
    .heading-actions {
        width: 100%;
    }
}
</style>
