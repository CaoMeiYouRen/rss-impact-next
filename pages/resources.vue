<script setup lang="ts">
import { Database, RefreshCw, Search, Trash2 } from '@lucide/vue'
import type { DataTableColumn } from 'caomei-ui'

interface ResourceItem {
    id: string
    url: string
    name?: string | null
    type?: string | null
    size?: number | null
    sizeFormat?: string | null
    hash: string
    status: string
    createdAt: string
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

const items = ref<ResourceItem[]>([])
const total = ref(0)
const page = ref(1)
const limit = ref(20)
const loading = ref(false)
const loadError = ref('')
const filterStatus = ref('')
const filterType = ref('')
const keyword = ref('')

const statusOptions = computed(() => [
    { value: '', label: t('resources.allStatuses') },
    { value: 'success', label: t('resources.status.success') },
    { value: 'fail', label: t('resources.status.fail') },
    { value: 'skip', label: t('resources.status.skip') },
    { value: 'unknown', label: t('resources.status.unknown') },
])

const columns = computed<DataTableColumn<ResourceItem>[]>(() => [
    { key: 'name', header: t('resources.columnName') },
    { key: 'type', header: t('resources.columnType') },
    { key: 'size', header: t('resources.columnSize') },
    { key: 'status', header: t('resources.columnStatus') },
    { key: 'hash', header: t('resources.columnHash') },
    { key: 'createdAt', header: t('resources.columnCreated') },
    { key: 'actions', header: '', width: '90px', align: 'right' },
])

function formatDate(value?: string | null): string {
    if (!value) {
        return '—'
    }
    const date = new Date(value)
    return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString(locale.value)
}

function statusTone(status: string): 'success' | 'danger' | 'warning' | 'neutral' {
    if (status === 'success') {
        return 'success'
    }
    if (status === 'fail') {
        return 'danger'
    }
    if (status === 'skip') {
        return 'warning'
    }
    return 'neutral'
}

async function loadResources(): Promise<void> {
    loading.value = true
    loadError.value = ''
    try {
        const query: Record<string, string | number> = { page: page.value, limit: limit.value }
        if (filterStatus.value) {
            query.status = filterStatus.value
        }
        if (filterType.value.trim()) {
            query.type = filterType.value.trim()
        }
        if (keyword.value.trim()) {
            query.keyword = keyword.value.trim()
        }
        const res = await $fetch<ApiEnvelope<Paginated<ResourceItem>>>('/api/resources', { query })
        items.value = res.data.items
        total.value = res.data.total
    } catch {
        loadError.value = t('resources.loadFailed')
    } finally {
        loading.value = false
    }
}

function applyFilters(): void {
    page.value = 1
    void loadResources()
}

async function onDelete(item: ResourceItem): Promise<void> {
    const confirmed = await confirmDialog.confirm({
        title: t('resources.deleteTitle'),
        description: t('resources.deleteDesc'),
        confirmLabel: t('actions.delete'),
        cancelLabel: t('actions.cancel'),
        tone: 'danger',
    })
    if (!confirmed) {
        return
    }
    try {
        await $fetch(`/api/resources/${item.id}`, { method: 'DELETE' })
        toast.success(t('resources.deleteSuccess'))
        if (items.value.length === 1 && page.value > 1) {
            page.value -= 1
        }
        await loadResources()
    } catch {
        toast.danger({ title: t('resources.deleteFailed') })
    }
}

function onPageChange(next: number): void {
    page.value = next
    void loadResources()
}

useHead(() => ({ title: `${t('resources.title')} - ${t('app.title')}` }))
onMounted(loadResources)
</script>

<template>
    <div class="page">
        <header class="page-heading">
            <div>
                <h1>{{ t('resources.title') }}</h1>
                <p>{{ t('resources.subtitle') }}</p>
            </div>
        </header>

        <div class="toolbar">
            <CaomeiSelect
                v-model="filterStatus"
                :options="statusOptions"
                option-label="label"
                option-value="value"
                allow-empty-value
                :label="t('resources.filterStatus')"
                :aria-label="t('resources.filterStatus')"
                class="filter-select"
                @update:model-value="applyFilters"
            />
            <CaomeiInput
                v-model="filterType"
                name="resourceType"
                :placeholder="t('resources.filterType')"
                :aria-label="t('resources.filterType')"
                class="short-input"
                @enter="applyFilters"
            />
            <CaomeiInput
                v-model="keyword"
                name="resourceKeyword"
                :placeholder="t('resources.keywordPlaceholder')"
                :aria-label="t('resources.keywordPlaceholder')"
                class="keyword-input"
                @enter="applyFilters"
            />
            <CaomeiButton variant="secondary" @click="applyFilters">
                <template #icon>
                    <Search aria-hidden="true" />
                </template>
                {{ t('resources.search') }}
            </CaomeiButton>
            <CaomeiButton
                variant="ghost"
                :loading="loading"
                @click="loadResources"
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
            :title="t('resources.loadFailed')"
            :description="loadError"
        >
            <template #actions>
                <CaomeiButton
                    variant="secondary"
                    size="sm"
                    @click="loadResources"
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
                :caption="t('resources.title')"
                :empty-text="t('resources.empty')"
                @update:page="onPageChange"
            >
                <template #cell-name="{row}">
                    <div class="name-cell">
                        <Database :size="18" aria-hidden="true" />
                        <div class="name-stack">
                            <strong>{{ row.name || t('resources.noName') }}</strong>
                            <span class="url-text">{{ row.url }}</span>
                        </div>
                    </div>
                </template>
                <template #cell-type="{row}">
                    <span class="muted">{{ row.type || '—' }}</span>
                </template>
                <template #cell-size="{row}">
                    <span class="muted">{{ row.sizeFormat || '—' }}</span>
                </template>
                <template #cell-status="{row}">
                    <CaomeiTag :tone="statusTone(row.status)" size="sm">
                        {{ t(`resources.status.${row.status}`) }}
                    </CaomeiTag>
                </template>
                <template #cell-hash="{row}">
                    <span class="hash-text">{{ row.hash || '—' }}</span>
                </template>
                <template #cell-createdAt="{row}">
                    <span class="muted">{{ formatDate(row.createdAt) }}</span>
                </template>
                <template #cell-actions="{row}">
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
                </template>
            </CaomeiDataTable>
        </div>

        <div v-if="!loadError" class="mobile-cards">
            <CaomeiSkeleton
                v-if="loading"
                variant="rectangular"
                :height="110"
            />
            <CaomeiEmpty v-else-if="items.length === 0" :title="t('resources.empty')" />
            <template v-else>
                <article
                    v-for="row in items"
                    :key="row.id"
                    class="card resource-card"
                >
                    <div class="card-head">
                        <strong class="name-cell"><Database :size="18" aria-hidden="true" />{{ row.name || t('resources.noName') }}</strong>
                        <CaomeiTag :tone="statusTone(row.status)" size="sm">
                            {{ t(`resources.status.${row.status}`) }}
                        </CaomeiTag>
                    </div>
                    <p class="url-text">
                        {{ row.url }}
                    </p>
                    <dl class="card-meta">
                        <div><dt>{{ t('resources.columnType') }}</dt><dd>{{ row.type || '—' }}</dd></div>
                        <div><dt>{{ t('resources.columnSize') }}</dt><dd>{{ row.sizeFormat || '—' }}</dd></div>
                        <div><dt>{{ t('resources.columnHash') }}</dt><dd>{{ row.hash || '—' }}</dd></div>
                        <div><dt>{{ t('resources.columnCreated') }}</dt><dd>{{ formatDate(row.createdAt) }}</dd></div>
                    </dl>
                    <div class="card-actions">
                        <CaomeiButton
                            variant="ghost"
                            tone="danger"
                            size="sm"
                            @click="onDelete(row)"
                        >
                            <template #icon>
                                <Trash2 aria-hidden="true" />
                            </template>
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

.short-input {
    max-width: 12rem;
}

.keyword-input {
    max-width: 16rem;
}

.name-cell {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    min-width: 0;
}

.name-stack {
    display: flex;
    flex-direction: column;
    gap: 0.125rem;
    min-width: 0;
}

.url-text {
    color: var(--caomei-color-text-muted);
    font-size: var(--caomei-font-size-sm);
    overflow-wrap: anywhere;
}

.hash-text {
    font-family: var(--caomei-font-family-mono, monospace);
    font-size: var(--caomei-font-size-sm);
    overflow-wrap: anywhere;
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

.card p {
    margin: 0;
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
