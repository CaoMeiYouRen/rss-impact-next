<script setup lang="ts">
import { Pencil, RefreshCw, Trash2 } from '@lucide/vue'
import type { DataTableColumn } from 'caomei-ui'

interface FeedItem {
    id: string
    url: string
    title: string
    isEnabled: boolean
    isFullText: boolean
    cron: string
    categoryId?: string | null
    lastFetchedAt?: string | null
    lastErrorAt?: string | null
    lastErrorMessage?: string | null
}

const props = defineProps<{
    feeds: FeedItem[]
    categories: { id: string, name: string }[]
    loading: boolean
    refreshingId: string
    total: number
    page: number
    rows: number
}>()

const emit = defineEmits<{
    (e: 'update:page', page: number): void
    (e: 'edit', feed: FeedItem): void
    (e: 'refresh', feed: FeedItem): void
    (e: 'delete', feed: FeedItem): void
    (e: 'toggle', feed: FeedItem, enabled: boolean): void
}>()

const { t } = useI18n()

const columns = computed<DataTableColumn<FeedItem>[]>(() => [
    { key: 'title', header: t('feeds.titleLabel') },
    { key: 'category', header: t('feeds.categoryLabel') },
    { key: 'cron', header: t('feeds.cronLabel') },
    { key: 'status', header: t('feeds.statusColumn'), width: '100px' },
    { key: 'enabled', header: t('feeds.enabledLabel'), width: '90px' },
    { key: 'actions', header: '', width: '132px', align: 'right' },
])

function categoryName(categoryId?: string | null): string {
    if (!categoryId) {
        return t('feeds.uncategorized')
    }
    return props.categories.find((item) => item.id === categoryId)?.name ?? t('feeds.uncategorized')
}

function cronLabel(cron: string): string {
    return t(`feeds.cron.${cron}`)
}

function status(row: FeedItem): { key: string, tone: 'danger' | 'success' | 'neutral', label: string } {
    if (row.lastErrorMessage) {
        return { key: 'error', tone: 'danger', label: t('status.error') }
    }
    if (row.lastFetchedAt) {
        return { key: 'ok', tone: 'success', label: t('status.ok') }
    }
    return { key: 'never', tone: 'neutral', label: t('status.never') }
}
</script>

<template>
    <div class="feed-list">
        <div class="feed-table">
            <CaomeiDataTable
                :data="feeds"
                :columns="columns"
                row-key="id"
                :loading="loading"
                lazy
                :total-records="total"
                :page="page"
                :rows="rows"
                paginator
                striped
                :caption="t('feeds.title')"
                :empty-text="t('feeds.empty')"
                @update:page="emit('update:page', $event)"
            >
                <template #cell-title="{row}">
                    <div class="feed-title">
                        <strong>{{ row.title || row.url }}</strong>
                        <span class="feed-url">{{ row.url }}</span>
                    </div>
                    <CaomeiTag
                        v-if="row.isFullText"
                        tone="primary"
                        size="sm"
                    >
                        {{ t('feeds.fullTextLabel') }}
                    </CaomeiTag>
                </template>
                <template #cell-category="{row}">
                    <span class="muted">{{ categoryName(row.categoryId) }}</span>
                </template>
                <template #cell-cron="{row}">
                    <span class="muted">{{ cronLabel(row.cron) }}</span>
                </template>
                <template #cell-status="{row}">
                    <div class="status-cell">
                        <CaomeiTag :tone="status(row).tone" size="sm">
                            {{ status(row).label }}
                        </CaomeiTag>
                        <span v-if="row.lastErrorMessage" class="error-text">{{ row.lastErrorMessage }}</span>
                    </div>
                </template>
                <template #cell-enabled="{row}">
                    <CaomeiSwitch
                        :model-value="row.isEnabled"
                        :label="t('feeds.enabledLabel')"
                        @update:model-value="emit('toggle', row, Boolean($event))"
                    />
                </template>
                <template #cell-actions="{row}">
                    <div class="row-actions">
                        <CaomeiButton
                            icon-only
                            variant="ghost"
                            :label="t('actions.refresh')"
                            :tooltip="t('actions.refresh')"
                            :loading="refreshingId === row.id"
                            @click="emit('refresh', row)"
                        >
                            <template #icon>
                                <RefreshCw aria-hidden="true" />
                            </template>
                        </CaomeiButton>
                        <CaomeiButton
                            icon-only
                            variant="ghost"
                            :label="t('actions.edit')"
                            :tooltip="t('actions.edit')"
                            @click="emit('edit', row)"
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
                            @click="emit('delete', row)"
                        >
                            <template #icon>
                                <Trash2 aria-hidden="true" />
                            </template>
                        </CaomeiButton>
                    </div>
                </template>
            </CaomeiDataTable>
        </div>

        <div class="feed-cards">
            <CaomeiSkeleton
                v-if="loading"
                variant="rectangular"
                :height="120"
            />
            <CaomeiEmpty
                v-else-if="feeds.length === 0"
                :title="t('feeds.empty')"
            />
            <template v-else>
                <article
                    v-for="row in feeds"
                    :key="row.id"
                    class="feed-card"
                >
                    <div class="card-head">
                        <div class="feed-title">
                            <strong>{{ row.title || row.url }}</strong>
                            <span class="feed-url">{{ row.url }}</span>
                        </div>
                        <CaomeiTag :tone="status(row).tone" size="sm">
                            {{ status(row).label }}
                        </CaomeiTag>
                    </div>
                    <p v-if="row.lastErrorMessage" class="error-text">
                        {{ row.lastErrorMessage }}
                    </p>
                    <dl class="card-meta">
                        <div><dt>{{ t('feeds.categoryLabel') }}</dt><dd>{{ categoryName(row.categoryId) }}</dd></div>
                        <div><dt>{{ t('feeds.cronLabel') }}</dt><dd>{{ cronLabel(row.cron) }}</dd></div>
                        <div>
                            <dt>{{ t('feeds.enabledLabel') }}</dt><dd>
                                <CaomeiSwitch
                                    :model-value="row.isEnabled"
                                    :label="t('feeds.enabledLabel')"
                                    @update:model-value="emit('toggle', row, Boolean($event))"
                                />
                            </dd>
                        </div>
                    </dl>
                    <div class="card-actions">
                        <CaomeiButton
                            variant="secondary"
                            size="sm"
                            :loading="refreshingId === row.id"
                            @click="emit('refresh', row)"
                        >
                            <template #icon>
                                <RefreshCw aria-hidden="true" />
                            </template>
                            {{ t('actions.refresh') }}
                        </CaomeiButton>
                        <CaomeiButton
                            variant="secondary"
                            size="sm"
                            @click="emit('edit', row)"
                        >
                            <template #icon>
                                <Pencil aria-hidden="true" />
                            </template>
                            {{ t('actions.edit') }}
                        </CaomeiButton>
                        <CaomeiButton
                            variant="ghost"
                            tone="danger"
                            size="sm"
                            @click="emit('delete', row)"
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
                    v-if="total > rows"
                    :total="total"
                    :items-per-page="rows"
                    :page="page"
                    @update:page="emit('update:page', $event)"
                />
            </div>
        </div>
    </div>
</template>

<style scoped>
.feed-title {
    display: flex;
    flex-direction: column;
    gap: 0.125rem;
    min-width: 0;
}

.feed-url {
    color: var(--caomei-color-text-muted);
    font-size: var(--caomei-font-size-sm);
    overflow-wrap: anywhere;
}

.muted {
    color: var(--caomei-color-text-muted);
}

.status-cell {
    display: flex;
    flex-direction: column;
    gap: 0.125rem;
    align-items: flex-start;
}

.error-text {
    margin: 0;
    color: var(--caomei-color-danger-text);
    font-size: var(--caomei-font-size-sm);
    overflow-wrap: anywhere;
}

.row-actions {
    display: inline-flex;
    gap: 0.125rem;
}

.feed-cards {
    display: none;
    flex-direction: column;
    gap: 0.75rem;
}

.feed-card {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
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
    gap: 0.375rem;
    margin: 0;
}

.card-meta > div {
    display: flex;
    align-items: center;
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
    .feed-table {
        display: none;
    }

    .feed-cards {
        display: flex;
    }
}
</style>
