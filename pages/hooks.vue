<script setup lang="ts">
import { Pencil, Plus, RefreshCw, Trash2, Webhook } from '@lucide/vue'
import type { DataTableColumn } from 'caomei-ui'

interface HookItem {
    id: string
    name: string
    type: string
    isReversed: boolean
    proxyConfigId?: string | null
    feeds?: { id: string, title: string, url: string }[]
    updatedAt: string
    config?: Record<string, unknown>
    filter?: Record<string, string | number | undefined>
    filterout?: Record<string, string | number | undefined>
}

interface HookOptions {
    hookTypes: string[]
    pushTypes: { value: string, label: string }[]
    webhookMethods: string[]
    aiActions: string[]
    aiContentTypes: string[]
    aiResponseFormats: string[]
    bitTorrentTypes: string[]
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

const items = ref<HookItem[]>([])
const total = ref(0)
const page = ref(1)
const limit = ref(20)
const loading = ref(false)
const loadError = ref('')
const filterType = ref('')
const filterReversed = ref('')
const keyword = ref('')

const options = ref<HookOptions>({
    hookTypes: [],
    pushTypes: [],
    webhookMethods: [],
    aiActions: [],
    aiContentTypes: [],
    aiResponseFormats: [],
    bitTorrentTypes: [],
})
const feeds = ref<{ id: string, title: string }[]>([])
const proxies = ref<{ id: string, name: string }[]>([])

const drawerOpen = ref(false)
const drawerMode = ref<'create' | 'edit'>('create')
const editingHook = ref<HookItem | null>(null)

const typeFilterOptions = computed(() => [
    { value: '', label: t('hooks.allTypes') },
    ...options.value.hookTypes.map((value) => ({ value, label: t(`hooks.types.${value}`) })),
])
const reversedFilterOptions = computed(() => [
    { value: '', label: t('hooks.allReversed') },
    { value: 'true', label: t('hooks.reversedOnly') },
    { value: 'false', label: t('hooks.normalOnly') },
])

const columns = computed<DataTableColumn<HookItem>[]>(() => [
    { key: 'name', header: t('hooks.columnName') },
    { key: 'type', header: t('hooks.columnType') },
    { key: 'feeds', header: t('hooks.columnFeeds') },
    { key: 'isReversed', header: t('hooks.columnReversed'), width: '90px' },
    { key: 'updatedAt', header: t('hooks.columnUpdated') },
    { key: 'actions', header: '', width: '110px', align: 'right' },
])

function formatDate(value?: string | null): string {
    if (!value) {
        return '—'
    }
    const date = new Date(value)
    return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString(locale.value)
}

async function loadHooks(): Promise<void> {
    loading.value = true
    loadError.value = ''
    try {
        const query: Record<string, string | number> = { page: page.value, limit: limit.value }
        if (filterType.value) {
            query.type = filterType.value
        }
        if (filterReversed.value) {
            query.isReversed = filterReversed.value
        }
        if (keyword.value.trim()) {
            query.keyword = keyword.value.trim()
        }
        const res = await $fetch<ApiEnvelope<Paginated<HookItem>>>('/api/hooks', { query })
        items.value = res.data.items
        total.value = res.data.total
    } catch {
        loadError.value = t('hooks.loadFailed')
    } finally {
        loading.value = false
    }
}

async function loadMeta(): Promise<void> {
    try {
        const [optionsRes, feedsRes, proxiesRes] = await Promise.all([
            $fetch<ApiEnvelope<HookOptions>>('/api/hooks/options'),
            $fetch<ApiEnvelope<Paginated<{ id: string, title: string }>>>('/api/feeds', { query: { page: 1, limit: 100 } }),
            $fetch<ApiEnvelope<{ id: string, name: string }[]>>('/api/proxy-configs'),
        ])
        options.value = optionsRes.data
        feeds.value = feedsRes.data.items
        proxies.value = proxiesRes.data
    } catch {
        // 元数据加载失败不阻塞列表
    }
}

async function openEdit(hook: HookItem): Promise<void> {
    try {
        const detail = await $fetch<ApiEnvelope<HookItem>>(`/api/hooks/${hook.id}`)
        editingHook.value = detail.data
        drawerMode.value = 'edit'
        drawerOpen.value = true
    } catch {
        toast.danger({ title: t('hooks.loadFailed') })
    }
}

function openCreate(): void {
    editingHook.value = null
    drawerMode.value = 'create'
    drawerOpen.value = true
}

function applyFilters(): void {
    page.value = 1
    void loadHooks()
}

async function onDelete(hook: HookItem): Promise<void> {
    const confirmed = await confirmDialog.confirm({
        title: t('hooks.deleteTitle'),
        description: t('hooks.deleteDesc'),
        confirmLabel: t('actions.delete'),
        cancelLabel: t('actions.cancel'),
        tone: 'danger',
    })
    if (!confirmed) {
        return
    }
    try {
        await $fetch(`/api/hooks/${hook.id}` as string, { method: 'DELETE' })
        toast.success(t('hooks.deleteSuccess'))
        if (items.value.length === 1 && page.value > 1) {
            page.value -= 1
        }
        await loadHooks()
    } catch {
        toast.danger({ title: t('hooks.deleteFailed') })
    }
}

function onPageChange(next: number): void {
    page.value = next
    void loadHooks()
}

useHead(() => ({ title: `${t('hooks.title')} - ${t('app.title')}` }))

onMounted(() => {
    void loadHooks()
    void loadMeta()
})
</script>

<template>
    <div class="page">
        <header class="page-heading">
            <div>
                <h1>{{ t('hooks.title') }}</h1>
                <p>{{ t('hooks.subtitle') }}</p>
            </div>
            <CaomeiButton variant="primary" @click="openCreate">
                <template #icon>
                    <Plus aria-hidden="true" />
                </template>
                {{ t('hooks.new') }}
            </CaomeiButton>
        </header>

        <div class="toolbar">
            <CaomeiSelect
                v-model="filterType"
                :options="typeFilterOptions"
                option-label="label"
                option-value="value"
                allow-empty-value
                :label="t('hooks.filterType')"
                :aria-label="t('hooks.filterType')"
                class="filter-select"
                @update:model-value="applyFilters"
            />
            <CaomeiSelect
                v-model="filterReversed"
                :options="reversedFilterOptions"
                option-label="label"
                option-value="value"
                allow-empty-value
                :label="t('hooks.filterReversed')"
                :aria-label="t('hooks.filterReversed')"
                class="filter-select"
                @update:model-value="applyFilters"
            />
            <CaomeiInput
                v-model="keyword"
                name="hookKeyword"
                :placeholder="t('hooks.keywordPlaceholder')"
                :aria-label="t('hooks.keywordPlaceholder')"
                class="keyword-input"
                @enter="applyFilters"
            />
            <CaomeiButton variant="secondary" @click="applyFilters">
                {{ t('hooks.search') }}
            </CaomeiButton>
            <CaomeiButton
                variant="ghost"
                :loading="loading"
                @click="loadHooks"
            >
                <template #icon>
                    <RefreshCw aria-hidden="true" />
                </template>
                {{ t('hooks.refresh') }}
            </CaomeiButton>
        </div>

        <CaomeiMessage
            v-if="loadError"
            tone="danger"
            role="alert"
            :title="t('hooks.loadFailed')"
            :description="loadError"
        >
            <template #actions>
                <CaomeiButton
                    variant="secondary"
                    size="sm"
                    @click="loadHooks"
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
                :caption="t('hooks.title')"
                :empty-text="t('hooks.empty')"
                @update:page="onPageChange"
            >
                <template #cell-name="{row}">
                    <span class="name-cell"><Webhook :size="18" aria-hidden="true" />{{ row.name }}</span>
                </template>
                <template #cell-type="{row}">
                    <CaomeiTag tone="primary" size="sm">
                        {{ t(`hooks.types.${row.type}`) }}
                    </CaomeiTag>
                </template>
                <template #cell-feeds="{row}">
                    <span class="muted">{{ t('hooks.feedsCount', {count: row.feeds?.length ?? 0}) }}</span>
                </template>
                <template #cell-isReversed="{row}">
                    <span class="muted">{{ row.isReversed ? t('hooks.yes') : t('hooks.no') }}</span>
                </template>
                <template #cell-updatedAt="{row}">
                    <span class="muted">{{ formatDate(row.updatedAt) }}</span>
                </template>
                <template #cell-actions="{row}">
                    <div class="row-actions">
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
            <CaomeiEmpty v-else-if="items.length === 0" :title="t('hooks.empty')" />
            <template v-else>
                <article
                    v-for="row in items"
                    :key="row.id"
                    class="card hook-card"
                >
                    <div class="card-head">
                        <strong class="name-cell"><Webhook :size="18" aria-hidden="true" />{{ row.name }}</strong>
                        <CaomeiTag tone="primary" size="sm">
                            {{ t(`hooks.types.${row.type}`) }}
                        </CaomeiTag>
                    </div>
                    <p class="muted">
                        {{ t('hooks.feedsCount', {count: row.feeds?.length ?? 0}) }} · {{ row.isReversed ? t('hooks.reversedOnly') : t('hooks.normalOnly') }}
                    </p>
                    <p class="muted">
                        {{ formatDate(row.updatedAt) }}
                    </p>
                    <div class="card-actions">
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

        <HooksHookFormDrawer
            v-model:open="drawerOpen"
            :mode="drawerMode"
            :hook="editingHook"
            :options="options"
            :feeds="feeds"
            :proxies="proxies"
            @saved="loadHooks"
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
