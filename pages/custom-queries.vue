<script setup lang="ts">
import { Copy, ExternalLink, Link as LinkIcon, Pencil, Plus, RefreshCw, Trash2 } from '@lucide/vue'
import type { DataTableColumn } from 'caomei-ui'

interface CustomQueryItem {
    id: string
    name: string
    scope: string
    format: string
    useAiSummary: boolean
    appendAiSummary: boolean
    url: string
    key?: string | null
    updatedAt: string
    filter?: Record<string, string | number | undefined>
    filterout?: Record<string, string | number | undefined>
    categories?: { id: string }[]
    feeds?: { id: string }[]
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

const items = ref<CustomQueryItem[]>([])
const total = ref(0)
const page = ref(1)
const limit = ref(20)
const loading = ref(false)
const loadError = ref('')
const keyword = ref('')
const filterFormat = ref('')
const categories = ref<{ id: string, name: string }[]>([])
const feeds = ref<{ id: string, title: string }[]>([])
const latestUrl = ref('')

const drawerOpen = ref(false)
const drawerMode = ref<'create' | 'edit'>('create')
const editing = ref<CustomQueryItem | null>(null)

const formatOptions = computed(() => [
    { value: '', label: t('customQueries.allFormats') },
    { value: 'rss2.0', label: t('customQueries.formatRss') },
    { value: 'atom', label: t('customQueries.formatAtom') },
    { value: 'json', label: t('customQueries.formatJson') },
])

const columns = computed<DataTableColumn<CustomQueryItem>[]>(() => [
    { key: 'name', header: t('customQueries.columnName') },
    { key: 'scope', header: t('customQueries.columnScope') },
    { key: 'format', header: t('customQueries.columnFormat') },
    { key: 'url', header: t('customQueries.columnUrl') },
    { key: 'updatedAt', header: t('customQueries.columnUpdated') },
    { key: 'actions', header: '', width: '140px', align: 'right' },
])

function scopeLabel(scope: string): string {
    return t(`customQueries.scope${scope === 'all' ? 'All' : scope === 'category' ? 'Category' : 'Feed'}`)
}

function formatLabel(format: string): string {
    return format === 'json' ? 'JSON Feed' : format === 'atom' ? 'Atom' : 'RSS 2.0'
}

function formatDate(value?: string | null): string {
    if (!value) {
        return '—'
    }
    const date = new Date(value)
    return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString(locale.value)
}

async function loadQueries(): Promise<void> {
    loading.value = true
    loadError.value = ''
    try {
        const query: Record<string, string | number> = { page: page.value, limit: limit.value }
        if (keyword.value.trim()) {
            query.keyword = keyword.value.trim()
        }
        if (filterFormat.value) {
            query.format = filterFormat.value
        }
        const res = await $fetch<ApiEnvelope<Paginated<CustomQueryItem>>>('/api/custom-queries', { query })
        items.value = res.data.items
        total.value = res.data.total
    } catch {
        loadError.value = t('customQueries.loadFailed')
    } finally {
        loading.value = false
    }
}

async function loadMeta(): Promise<void> {
    try {
        const [categoryRes, feedRes] = await Promise.all([
            $fetch<ApiEnvelope<{ id: string, name: string }[]>>('/api/categories'),
            $fetch<ApiEnvelope<Paginated<{ id: string, title: string }>>>('/api/feeds', { query: { page: 1, limit: 100 } }),
        ])
        categories.value = categoryRes.data
        feeds.value = feedRes.data.items
    } catch {
        // 元数据失败不阻塞列表
    }
}

function applyFilters(): void {
    page.value = 1
    void loadQueries()
}

function openCreate(): void {
    editing.value = null
    drawerMode.value = 'create'
    drawerOpen.value = true
}

function openEdit(item: CustomQueryItem): void {
    editing.value = item
    drawerMode.value = 'edit'
    latestUrl.value = item.url
    drawerOpen.value = true
}

function onSaved(detail: Record<string, unknown>): void {
    if (typeof detail.url === 'string') {
        latestUrl.value = detail.url
    }
    void loadQueries()
}

async function copyUrl(url: string): Promise<void> {
    try {
        await navigator.clipboard.writeText(url)
        toast.success(t('customQueries.copied'))
    } catch {
        toast.danger({ title: t('customQueries.copyFailed') })
    }
}

async function onDelete(item: CustomQueryItem): Promise<void> {
    const confirmed = await confirmDialog.confirm({
        title: t('customQueries.deleteTitle'),
        description: t('customQueries.deleteDesc'),
        confirmLabel: t('actions.delete'),
        cancelLabel: t('actions.cancel'),
        tone: 'danger',
    })
    if (!confirmed) {
        return
    }
    try {
        await $fetch(`/api/custom-queries/${item.id}`, { method: 'DELETE' })
        toast.success(t('customQueries.deleteSuccess'))
        if (latestUrl.value === item.url) {
            latestUrl.value = ''
        }
        if (items.value.length === 1 && page.value > 1) {
            page.value -= 1
        }
        await loadQueries()
    } catch {
        toast.danger({ title: t('customQueries.deleteFailed') })
    }
}

function onPageChange(next: number): void {
    page.value = next
    void loadQueries()
}

useHead(() => ({ title: `${t('customQueries.title')} - ${t('app.title')}` }))

onMounted(() => {
    void loadQueries()
    void loadMeta()
})
</script>

<template>
    <div class="page">
        <header class="page-heading">
            <div>
                <h1>{{ t('customQueries.title') }}</h1>
                <p>{{ t('customQueries.subtitle') }}</p>
            </div>
            <CaomeiButton variant="primary" @click="openCreate">
                <template #icon>
                    <Plus aria-hidden="true" />
                </template>
                {{ t('customQueries.new') }}
            </CaomeiButton>
        </header>

        <div v-if="latestUrl" class="url-panel">
            <label class="url-label" for="latest-custom-query-url">{{ t('customQueries.urlLabel') }}</label>
            <div class="url-row">
                <CaomeiInput
                    id="latest-custom-query-url"
                    :model-value="latestUrl"
                    name="latestCustomQueryUrl"
                    readonly
                    :aria-label="t('customQueries.urlLabel')"
                />
                <CaomeiButton variant="secondary" @click="copyUrl(latestUrl)">
                    <template #icon>
                        <Copy aria-hidden="true" />
                    </template>
                    {{ t('customQueries.copy') }}
                </CaomeiButton>
                <a
                    :href="latestUrl"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="open-link"
                >
                    <ExternalLink :size="16" aria-hidden="true" />
                    {{ t('customQueries.open') }}
                </a>
            </div>
            <p class="hint">
                {{ t('customQueries.urlHint') }}
            </p>
        </div>

        <div class="toolbar">
            <CaomeiSelect
                v-model="filterFormat"
                :options="formatOptions"
                option-label="label"
                option-value="value"
                allow-empty-value
                :label="t('customQueries.filterFormat')"
                :aria-label="t('customQueries.filterFormat')"
                class="filter-select"
                @update:model-value="applyFilters"
            />
            <CaomeiInput
                v-model="keyword"
                name="customQueryKeyword"
                :placeholder="t('customQueries.keywordPlaceholder')"
                :aria-label="t('customQueries.keywordPlaceholder')"
                class="keyword-input"
                @enter="applyFilters"
            />
            <CaomeiButton variant="secondary" @click="applyFilters">
                {{ t('customQueries.search') }}
            </CaomeiButton>
            <CaomeiButton
                variant="ghost"
                :loading="loading"
                @click="loadQueries"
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
            :title="t('customQueries.loadFailed')"
            :description="loadError"
        >
            <template #actions>
                <CaomeiButton
                    variant="secondary"
                    size="sm"
                    @click="loadQueries"
                >
                    {{ t('actions.retry') }}
                </CaomeiButton>
            </template>
        </CaomeiMessage>

        <div v-if="!loadError" class="desktop-table">
            <CaomeiDataTable
                :data="items"
                :columns="columns"
                row-key="id"
                :loading="loading"
                lazy
                :total-records="total"
                :page="page"
                :rows="limit"
                paginator
                striped
                :caption="t('customQueries.title')"
                :empty-text="t('customQueries.empty')"
                @update:page="onPageChange"
            >
                <template #cell-name="{row}">
                    <span class="name-cell"><LinkIcon :size="18" aria-hidden="true" />{{ row.name }}</span>
                </template>
                <template #cell-scope="{row}">
                    <span class="muted">{{ scopeLabel(row.scope) }}</span>
                </template>
                <template #cell-format="{row}">
                    <CaomeiTag size="sm">
                        {{ formatLabel(row.format) }}
                    </CaomeiTag>
                </template>
                <template #cell-url="{row}">
                    <span class="url-text">{{ row.url }}</span>
                </template>
                <template #cell-updatedAt="{row}">
                    <span class="muted">{{ formatDate(row.updatedAt) }}</span>
                </template>
                <template #cell-actions="{row}">
                    <div class="row-actions">
                        <CaomeiButton
                            icon-only
                            variant="ghost"
                            :label="t('customQueries.copy')"
                            :tooltip="t('customQueries.copy')"
                            @click="copyUrl(row.url)"
                        >
                            <template #icon>
                                <Copy aria-hidden="true" />
                            </template>
                        </CaomeiButton>
                        <CaomeiButton
                            icon-only
                            variant="ghost"
                            :label="t('actions.edit')"
                            :tooltip="t('actions.edit')"
                            @click="openEdit(row)"
                        >
                            <template #icon>
                                <Pencil aria-hidden="true" />
                            </template>
                        </CaomeiButton>
                        <CaomeiButton
                            icon-only
                            variant="ghost"
                            tone="danger"
                            :label="t('actions.delete')"
                            :tooltip="t('actions.delete')"
                            @click="onDelete(row)"
                        >
                            <template #icon>
                                <Trash2 aria-hidden="true" />
                            </template>
                        </CaomeiButton>
                    </div>
                </template>
            </CaomeiDataTable>
        </div>

        <div v-if="!loadError" class="mobile-cards">
            <CaomeiSkeleton
                v-if="loading"
                variant="rectangular"
                :height="100"
            />
            <CaomeiEmpty v-else-if="items.length === 0" :title="t('customQueries.empty')" />
            <template v-else>
                <article
                    v-for="row in items"
                    :key="row.id"
                    class="card custom-query-card"
                >
                    <div class="card-head">
                        <strong class="name-cell"><LinkIcon :size="18" aria-hidden="true" />{{ row.name }}</strong>
                        <CaomeiTag size="sm">
                            {{ formatLabel(row.format) }}
                        </CaomeiTag>
                    </div>
                    <p class="muted">
                        {{ scopeLabel(row.scope) }} · {{ formatDate(row.updatedAt) }}
                    </p>
                    <p class="url-text">
                        {{ row.url }}
                    </p>
                    <div class="card-actions">
                        <CaomeiButton
                            variant="secondary"
                            size="sm"
                            @click="copyUrl(row.url)"
                        >
                            {{ t('customQueries.copy') }}
                        </CaomeiButton>
                        <CaomeiButton
                            variant="secondary"
                            size="sm"
                            @click="openEdit(row)"
                        >
                            {{ t('actions.edit') }}
                        </CaomeiButton>
                        <CaomeiButton
                            variant="ghost"
                            tone="danger"
                            size="sm"
                            @click="onDelete(row)"
                        >
                            {{ t('actions.delete') }}
                        </CaomeiButton>
                    </div>
                </article>
            </template>
            <div class="card-pagination">
                <CaomeiPaginator
                    v-if="total > limit"
                    :total="total"
                    :items-per-page="limit"
                    :page="page"
                    @update:page="onPageChange"
                />
            </div>
        </div>

        <CustomQueriesCustomQueryFormDrawer
            v-model:open="drawerOpen"
            :mode="drawerMode"
            :query="editing"
            :categories="categories"
            :feeds="feeds"
            @saved="onSaved"
        />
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
}

.page-heading p {
    margin: 0;
    color: var(--caomei-color-text-muted);
}

.url-panel {
    display: flex;
    flex-direction: column;
    gap: 0.375rem;
    padding: 0.75rem;
    border: 1px solid var(--caomei-color-border);
    border-radius: var(--caomei-radius-md);
    background-color: var(--caomei-color-bg-elevated);
}

.url-label {
    font-weight: 600;
    font-size: var(--caomei-font-size-sm);
}

.url-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
}

.open-link {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    min-height: 44px;
    padding: 0 0.5rem;
    color: var(--caomei-color-primary-text);
}

.hint {
    margin: 0;
    color: var(--caomei-color-text-muted);
    font-size: var(--caomei-font-size-sm);
}

.toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
}

.filter-select {
    --caomei-select-max-width: 14rem;
}

.keyword-input {
    max-width: 16rem;
}

.name-cell {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
}

.muted {
    color: var(--caomei-color-text-muted);
}

.url-text {
    color: var(--caomei-color-text-muted);
    font-size: var(--caomei-font-size-sm);
    overflow-wrap: anywhere;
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

.card {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    padding: 1rem;
    border: 1px solid var(--caomei-color-border);
    border-radius: var(--caomei-radius-lg);
    background-color: var(--caomei-color-bg-elevated);
}

.card-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 0.75rem;
}

.card p {
    margin: 0;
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

@media (width <= 767px) {
    .desktop-table {
        display: none;
    }

    .mobile-cards {
        display: flex;
    }
}
</style>
