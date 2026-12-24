<script setup lang="ts">
import { RefreshCw } from '@lucide/vue'
import type { DataTableColumn, DatePickerModelValue } from 'caomei-ui'

definePageMeta({ middleware: ['admin'] })

interface DailyCountItem {
    id: string
    date: string
    articleCount: number
    resourceCount: number
    webhookLogCount: number
    feedCount: number
    categoryCount: number
    hookCount: number
    customQueryCount: number
    proxyConfigCount: number
    userCount: number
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

const items = ref<DailyCountItem[]>([])
const total = ref(0)
const page = ref(1)
const limit = ref(20)
const loading = ref(false)
const loadError = ref('')
const startDate = ref('')
const endDate = ref('')
const dateRange = ref<DatePickerModelValue>(null)
const dayNum = ref<number | null>(30)
const recounting = ref(false)

const countFields: { key: keyof Pick<DailyCountItem, 'articleCount' | 'resourceCount' | 'webhookLogCount' | 'feedCount' | 'categoryCount' | 'hookCount' | 'customQueryCount' | 'proxyConfigCount' | 'userCount'>, labelKey: string }[] = [
    { key: 'articleCount', labelKey: 'admin.dailyCount.columnArticles' },
    { key: 'resourceCount', labelKey: 'admin.dailyCount.columnResources' },
    { key: 'webhookLogCount', labelKey: 'admin.dailyCount.columnHookLogs' },
    { key: 'feedCount', labelKey: 'admin.dailyCount.columnFeeds' },
    { key: 'categoryCount', labelKey: 'admin.dailyCount.columnCategories' },
    { key: 'hookCount', labelKey: 'admin.dailyCount.columnHooks' },
    { key: 'customQueryCount', labelKey: 'admin.dailyCount.columnCustomQueries' },
    { key: 'proxyConfigCount', labelKey: 'admin.dailyCount.columnProxyConfigs' },
    { key: 'userCount', labelKey: 'admin.dailyCount.columnUsers' },
]

const columns = computed<DataTableColumn<DailyCountItem>[]>(() => [
    { key: 'date', header: t('admin.dailyCount.columnDate') },
    ...countFields.map((field) => ({ key: field.key, header: t(field.labelKey), align: 'right' as const })),
])

function toDateOnly(value: Date): string {
    const year = String(value.getFullYear()).padStart(4, '0')
    const month = String(value.getMonth() + 1).padStart(2, '0')
    const day = String(value.getDate()).padStart(2, '0')
    return `${year}-${month}-${day}`
}

function extractErrorMessage(error: unknown, fallback: string): string {
    const message = (error as { data?: { message?: string } })?.data?.message
    return typeof message === 'string' && message ? message : fallback
}

async function loadDailyCounts(): Promise<void> {
    loading.value = true
    loadError.value = ''
    try {
        const query: Record<string, string | number> = { page: page.value, limit: limit.value }
        if (startDate.value) {
            query.startDate = startDate.value
        }
        if (endDate.value) {
            query.endDate = endDate.value
        }
        const res = await $fetch<ApiEnvelope<Paginated<DailyCountItem>>>('/api/admin/daily-count', { query })
        items.value = res.data.items
        total.value = res.data.total
    } catch {
        loadError.value = t('admin.dailyCount.loadFailed')
    } finally {
        loading.value = false
    }
}

function onDateRangeChange(value: DatePickerModelValue): void {
    if (Array.isArray(value) && value.length === 2) {
        startDate.value = toDateOnly(value[0])
        endDate.value = toDateOnly(value[1])
    } else if (value instanceof Date) {
        startDate.value = toDateOnly(value)
        endDate.value = toDateOnly(value)
    } else {
        startDate.value = ''
        endDate.value = ''
    }
    page.value = 1
    void loadDailyCounts()
}

function resetFilters(): void {
    dateRange.value = null
    startDate.value = ''
    endDate.value = ''
    page.value = 1
    void loadDailyCounts()
}

function applyFilters(): void {
    page.value = 1
    void loadDailyCounts()
}

function onPageChange(next: number): void {
    page.value = next
    void loadDailyCounts()
}

async function onRecount(): Promise<void> {
    if (recounting.value) {
        return
    }
    const days = dayNum.value
    if (!days || !Number.isInteger(days) || days < 1 || days > 365) {
        toast.danger({ title: t('admin.dailyCount.recountRange') })
        return
    }
    const confirmed = await confirmDialog.confirm({
        title: t('admin.dailyCount.recountConfirmTitle', { days }),
        description: t('admin.dailyCount.recountConfirmDesc', { days }),
        confirmLabel: t('admin.dailyCount.recountButton'),
        cancelLabel: t('actions.cancel'),
    })
    if (!confirmed) {
        return
    }
    recounting.value = true
    try {
        await $fetch('/api/admin/daily-count/re-count', { method: 'POST', body: { dayNum: days } })
        toast.success(t('admin.dailyCount.recountSuccess', { days }))
        await loadDailyCounts()
    } catch (error: unknown) {
        toast.danger({ title: t('admin.dailyCount.recountFailed'), description: extractErrorMessage(error, t('admin.dailyCount.recountFailed')) })
    } finally {
        recounting.value = false
    }
}

useHead(() => ({ title: `${t('admin.dailyCount.title')} - ${t('app.title')}` }))

onMounted(() => {
    void loadDailyCounts()
})
</script>

<template>
    <div class="page">
        <header class="page-heading">
            <div>
                <h1>{{ t('admin.dailyCount.title') }}</h1>
                <p>{{ t('admin.dailyCount.subtitle') }}</p>
            </div>
            <CaomeiButton
                variant="ghost"
                :loading="loading"
                @click="loadDailyCounts"
            >
                <template #icon>
                    <RefreshCw aria-hidden="true" />
                </template>
                {{ t('actions.refresh') }}
            </CaomeiButton>
        </header>

        <div class="toolbar">
            <div class="filter-field">
                <span class="field-label">{{ t('admin.dailyCount.dateRange') }}</span>
                <CaomeiDatePicker
                    v-model="dateRange"
                    selection-mode="range"
                    :label="t('admin.dailyCount.dateRange')"
                    date-format="yy-mm-dd"
                    @update:model-value="onDateRangeChange"
                />
            </div>
            <div class="filter-field">
                <label class="field-label" for="daily-recount-days">{{ t('admin.dailyCount.recountLabel') }}</label>
                <CaomeiInputNumber
                    id="daily-recount-days"
                    v-model="dayNum"
                    name="dayNum"
                    :min="1"
                    :max="365"
                    :step="1"
                    :controls="true"
                    class="day-input"
                />
            </div>
            <CaomeiButton
                variant="primary"
                :loading="recounting"
                :disabled="recounting"
                @click="onRecount"
            >
                {{ t('admin.dailyCount.recountButton') }}
            </CaomeiButton>
            <CaomeiButton variant="ghost" @click="resetFilters">
                {{ t('admin.dailyCount.resetFilter') }}
            </CaomeiButton>
        </div>

        <CaomeiMessage
            v-if="loadError"
            tone="danger"
            role="alert"
            :title="t('admin.dailyCount.loadFailed')"
            :description="loadError"
        >
            <template #actions>
                <CaomeiButton
                    variant="secondary"
                    size="sm"
                    @click="loadDailyCounts"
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
                :caption="t('admin.dailyCount.title')"
                :empty-text="t('admin.dailyCount.empty')"
                @update:page="onPageChange"
            >
                <template #cell-date="{row}">
                    <strong>{{ row.date }}</strong>
                </template>
            </CaomeiDataTable>
        </div>

        <div v-if="!loadError" class="mobile-cards">
            <CaomeiSkeleton
                v-if="loading"
                variant="rectangular"
                :height="120"
            />
            <CaomeiEmpty v-else-if="items.length === 0" :title="t('admin.dailyCount.empty')" />
            <template v-else>
                <article
                    v-for="row in items"
                    :key="row.id"
                    class="card"
                >
                    <strong class="card-date">{{ row.date }}</strong>
                    <dl class="count-grid">
                        <div
                            v-for="field in countFields"
                            :key="field.key"
                            class="count-item"
                        >
                            <dt>{{ t(field.labelKey) }}</dt>
                            <dd>{{ row[field.key] }}</dd>
                        </div>
                    </dl>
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
    align-items: flex-end;
    gap: 0.75rem;
}

.filter-field {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
}

.field-label {
    font-size: var(--caomei-font-size-sm);
    color: var(--caomei-color-text-muted);
}

.day-input {
    width: 7rem;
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

.card-date {
    font-size: var(--caomei-font-size-md);
}

.count-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.5rem;
    margin: 0;
}

.count-item {
    display: flex;
    flex-direction: column;
    gap: 0.125rem;
}

.count-item dt {
    font-size: var(--caomei-font-size-sm);
    color: var(--caomei-color-text-muted);
}

.count-item dd {
    margin: 0;
    font-weight: 600;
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
