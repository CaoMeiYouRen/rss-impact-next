<script setup lang="ts">
import { Eye, RefreshCw, ScrollText } from '@lucide/vue'
import type { DataTableColumn } from 'caomei-ui'

interface HookLogSummary {
    id: string
    type: string
    status: string
    statusCode?: number | null
    statusText?: string | null
    retryCount: number
    hook?: { id: string, name: string, type: string } | null
    feed?: { id: string, title: string, url: string } | null
    articles: { id: string }[]
    createdAt: string
    updatedAt: string
}

interface HookLogDetail extends Omit<HookLogSummary, 'articles'> {
    data?: unknown
    headers?: unknown
    articles: { id: string, title?: string | null, link?: string | null }[]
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

const items = ref<HookLogSummary[]>([])
const total = ref(0)
const page = ref(1)
const limit = ref(20)
const loading = ref(false)
const loadError = ref('')
const filterType = ref('')
const filterStatus = ref('')
const filterHookId = ref('')
const filterFeedId = ref('')
const hooks = ref<{ id: string, name: string }[]>([])
const feeds = ref<{ id: string, title: string }[]>([])
const detailOpen = ref(false)
const detailLoading = ref(false)
const detail = ref<HookLogDetail | null>(null)

const typeOptions = computed(() => [
    { value: '', label: t('hookLogs.allTypes') },
    { value: 'notification', label: t('hookLogs.type.notification') },
    { value: 'webhook', label: t('hookLogs.type.webhook') },
])
const hookOptions = computed(() => [
    { value: '', label: t('hookLogs.allHooks') },
    ...hooks.value.map((hook) => ({ value: hook.id, label: hook.name })),
])
const feedOptions = computed(() => [
    { value: '', label: t('hookLogs.allFeeds') },
    ...feeds.value.map((feed) => ({ value: feed.id, label: feed.title })),
])
const statusOptions = computed(() => [
    { value: '', label: t('hookLogs.allStatuses') },
    { value: 'success', label: t('hookLogs.status.success') },
    { value: 'fail', label: t('hookLogs.status.fail') },
    { value: 'unknown', label: t('hookLogs.status.unknown') },
])

const columns = computed<DataTableColumn<HookLogSummary>[]>(() => [
    { key: 'type', header: t('hookLogs.columnType') },
    { key: 'status', header: t('hookLogs.columnStatus') },
    { key: 'code', header: t('hookLogs.columnCode') },
    { key: 'hook', header: t('hookLogs.columnHook') },
    { key: 'feed', header: t('hookLogs.columnFeed') },
    { key: 'articles', header: t('hookLogs.columnArticles'), width: '84px' },
    { key: 'createdAt', header: t('hookLogs.columnCreated') },
    { key: 'actions', header: '', width: '90px', align: 'right' },
])

function statusTone(status: string): 'success' | 'danger' | 'warning' {
    if (status === 'success') {
        return 'success'
    }
    if (status === 'fail') {
        return 'danger'
    }
    return 'warning'
}

function formatDate(value?: string | null): string {
    if (!value) {
        return '—'
    }
    const date = new Date(value)
    return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString(locale.value)
}

async function loadLogs(): Promise<void> {
    loading.value = true
    loadError.value = ''
    try {
        const query: Record<string, string | number> = { page: page.value, limit: limit.value }
        if (filterType.value) {
            query.type = filterType.value
        }
        if (filterStatus.value) {
            query.status = filterStatus.value
        }
        if (filterHookId.value) {
            query.hookId = filterHookId.value
        }
        if (filterFeedId.value) {
            query.feedId = filterFeedId.value
        }
        const res = await $fetch<ApiEnvelope<Paginated<HookLogSummary>>>('/api/hook-logs', { query })
        items.value = res.data.items
        total.value = res.data.total
    } catch {
        loadError.value = t('hookLogs.loadFailed')
    } finally {
        loading.value = false
    }
}

async function loadMeta(): Promise<void> {
    try {
        const [hookRes, feedRes] = await Promise.all([
            $fetch<ApiEnvelope<Paginated<{ id: string, name: string }>>>('/api/hooks', { query: { page: 1, limit: 100 } }),
            $fetch<ApiEnvelope<Paginated<{ id: string, title: string }>>>('/api/feeds', { query: { page: 1, limit: 100 } }),
        ])
        hooks.value = hookRes.data.items
        feeds.value = feedRes.data.items
    } catch {
        // 筛选项加载失败不阻塞日志列表
    }
}

function applyFilters(): void {
    page.value = 1
    void loadLogs()
}

async function openDetail(row: HookLogSummary): Promise<void> {
    detailOpen.value = true
    detailLoading.value = true
    detail.value = null
    try {
        const res = await $fetch<ApiEnvelope<HookLogDetail>>(`/api/hook-logs/${row.id}`)
        detail.value = res.data
    } catch {
        toast.danger({ title: t('hookLogs.detailFailed') })
    } finally {
        detailLoading.value = false
    }
}

function onPageChange(next: number): void {
    page.value = next
    void loadLogs()
}

useHead(() => ({ title: `${t('hookLogs.title')} - ${t('app.title')}` }))
onMounted(() => {
    void loadLogs()
    void loadMeta()
})
</script>

<template>
    <div class="page">
        <header class="page-heading">
            <div>
                <h1>{{ t('hookLogs.title') }}</h1>
                <p>{{ t('hookLogs.subtitle') }}</p>
            </div>
        </header>

        <div class="toolbar">
            <CaomeiSelect
                v-model="filterType"
                :options="typeOptions"
                option-label="label"
                option-value="value"
                allow-empty-value
                :label="t('hookLogs.filterType')"
                :aria-label="t('hookLogs.filterType')"
                class="filter-select"
                @update:model-value="applyFilters"
            />
            <CaomeiSelect
                v-model="filterStatus"
                :options="statusOptions"
                option-label="label"
                option-value="value"
                allow-empty-value
                :label="t('hookLogs.filterStatus')"
                :aria-label="t('hookLogs.filterStatus')"
                class="filter-select"
                @update:model-value="applyFilters"
            />
            <CaomeiSelect
                v-model="filterHookId"
                :options="hookOptions"
                option-label="label"
                option-value="value"
                allow-empty-value
                :label="t('hookLogs.filterHook')"
                :aria-label="t('hookLogs.filterHook')"
                class="filter-select"
                @update:model-value="applyFilters"
            />
            <CaomeiSelect
                v-model="filterFeedId"
                :options="feedOptions"
                option-label="label"
                option-value="value"
                allow-empty-value
                :label="t('hookLogs.filterFeed')"
                :aria-label="t('hookLogs.filterFeed')"
                class="filter-select"
                @update:model-value="applyFilters"
            />
            <CaomeiButton
                variant="ghost"
                :loading="loading"
                @click="loadLogs"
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
            :title="t('hookLogs.loadFailed')"
            :description="loadError"
        >
            <template #actions>
                <CaomeiButton
                    variant="secondary"
                    size="sm"
                    @click="loadLogs"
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
                :caption="t('hookLogs.title')"
                :empty-text="t('hookLogs.empty')"
                @update:page="onPageChange"
            >
                <template #cell-type="{row}">
                    <span class="name-cell"><ScrollText :size="16" aria-hidden="true" />{{ t(`hookLogs.type.${row.type}`) }}</span>
                </template>
                <template #cell-status="{row}">
                    <CaomeiTag :tone="statusTone(row.status)" size="sm">
                        {{ t(`hookLogs.status.${row.status}`) }}
                    </CaomeiTag>
                </template>
                <template #cell-code="{row}">
                    <span class="muted">{{ row.statusCode ?? '—' }} {{ row.statusText || '' }}</span>
                </template>
                <template #cell-hook="{row}">
                    <span class="muted">{{ row.hook?.name || '—' }}</span>
                </template>
                <template #cell-feed="{row}">
                    <span class="muted">{{ row.feed?.title || '—' }}</span>
                </template>
                <template #cell-articles="{row}">
                    <span class="muted">{{ row.articles.length }}</span>
                </template>
                <template #cell-createdAt="{row}">
                    <span class="muted">{{ formatDate(row.createdAt) }}</span>
                </template>
                <template #cell-actions="{row}">
                    <CaomeiButton
                        icon-only
                        variant="ghost"
                        :label="t('hookLogs.viewDetail')"
                        :tooltip="t('hookLogs.viewDetail')"
                        @click="openDetail(row)"
                    >
                        <template #icon>
                            <Eye aria-hidden="true" />
                        </template>
                    </CaomeiButton>
                </template>
            </CaomeiDataTable>
        </div>

        <div v-if="!loadError" class="mobile-cards">
            <CaomeiSkeleton
                v-if="loading"
                variant="rectangular"
                :height="110"
            />
            <CaomeiEmpty v-else-if="items.length === 0" :title="t('hookLogs.empty')" />
            <template v-else>
                <article
                    v-for="row in items"
                    :key="row.id"
                    class="card hook-log-card"
                >
                    <div class="card-head">
                        <strong class="name-cell"><ScrollText :size="16" aria-hidden="true" />{{ t(`hookLogs.type.${row.type}`) }}</strong>
                        <CaomeiTag :tone="statusTone(row.status)" size="sm">
                            {{ t(`hookLogs.status.${row.status}`) }}
                        </CaomeiTag>
                    </div>
                    <dl class="card-meta">
                        <div><dt>{{ t('hookLogs.columnCode') }}</dt><dd>{{ row.statusCode ?? '—' }} {{ row.statusText || '' }}</dd></div>
                        <div><dt>{{ t('hookLogs.columnHook') }}</dt><dd>{{ row.hook?.name || '—' }}</dd></div>
                        <div><dt>{{ t('hookLogs.columnFeed') }}</dt><dd>{{ row.feed?.title || '—' }}</dd></div>
                        <div><dt>{{ t('hookLogs.columnArticles') }}</dt><dd>{{ row.articles.length }}</dd></div>
                        <div><dt>{{ t('hookLogs.columnCreated') }}</dt><dd>{{ formatDate(row.createdAt) }}</dd></div>
                    </dl>
                    <div class="card-actions">
                        <CaomeiButton
                            variant="secondary"
                            size="sm"
                            @click="openDetail(row)"
                        >
                            {{ t('hookLogs.viewDetail') }}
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

        <HookLogsHookLogDetailDrawer
            v-model:open="detailOpen"
            :log="detail"
            :loading="detailLoading"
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

.page-heading h1 {
    margin: 0 0 0.25rem;
    font-size: clamp(1.5rem, 3vw, 1.9rem);
}

.page-heading p {
    margin: 0;
    color: var(--caomei-color-text-muted);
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

.name-cell {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
}

.muted {
    color: var(--caomei-color-text-muted);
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

.card-meta {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    margin: 0;
}

.card-meta > div {
    display: flex;
    justify-content: space-between;
    gap: 0.5rem;
}

.card-meta dt {
    color: var(--caomei-color-text-muted);
    font-size: var(--caomei-font-size-sm);
}

.card-meta dd {
    margin: 0;
    font-size: var(--caomei-font-size-sm);
    overflow-wrap: anywhere;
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
