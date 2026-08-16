<script setup lang="ts">
import { useToast } from 'primevue/usetoast'
import { RSS_CRON_OPTIONS } from '~/lib/rss/constants'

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
    createdAt: string
}

interface CategoryItem {
    id: string
    name: string
}

interface ApiEnvelope<T> {
    code: number
    message: string
    data: T
    timestamp: string
}

interface Paginated<T> {
    items: T[]
    total: number
    page: number
    limit: number
    totalPages: number
}

const toast = useToast()

const feeds = ref<FeedItem[]>([])
const categories = ref<CategoryItem[]>([])
const total = ref(0)
const page = ref(1)
const limit = ref(10)
const loading = ref(false)
const refreshingId = ref('')

const dialogVisible = ref(false)
const dialogMode = ref<'create' | 'edit'>('create')
const saving = ref(false)
const editingFeed = ref<FeedItem | null>(null)
const form = ref({
    url: '',
    title: '',
    cron: 'EVERY_10_MINUTES',
    isEnabled: true,
    isFullText: false,
    categoryId: null as string | null,
})

async function loadFeeds() {
    loading.value = true
    try {
        const res = await $fetch<ApiEnvelope<Paginated<FeedItem>>>('/api/feeds', {
            query: { page: page.value, limit: limit.value },
        })
        feeds.value = res.data.items
        total.value = res.data.total
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : '加载失败'
        toast.add({ severity: 'error', summary: '加载失败', detail: message, life: 3000 })
    } finally {
        loading.value = false
    }
}

async function loadCategories() {
    try {
        const res = await $fetch<ApiEnvelope<CategoryItem[]>>('/api/categories')
        categories.value = res.data
    } catch {
        categories.value = []
    }
}

function openCreate() {
    dialogMode.value = 'create'
    editingFeed.value = null
    form.value = {
        url: '',
        title: '',
        cron: 'EVERY_10_MINUTES',
        isEnabled: true,
        isFullText: false,
        categoryId: categories.value[0]?.id ?? null,
    }
    dialogVisible.value = true
}

function openEdit(feed: FeedItem) {
    dialogMode.value = 'edit'
    editingFeed.value = feed
    form.value = {
        url: feed.url,
        title: feed.title,
        cron: feed.cron,
        isEnabled: feed.isEnabled,
        isFullText: feed.isFullText,
        categoryId: feed.categoryId ?? null,
    }
    dialogVisible.value = true
}

async function saveFeed() {
    if (!form.value.url) {
        toast.add({ severity: 'warn', summary: '提示', detail: '请填写订阅源 URL', life: 3000 })
        return
    }
    saving.value = true
    try {
        if (dialogMode.value === 'create') {
            await $fetch('/api/feeds', { method: 'POST', body: form.value })
            toast.add({ severity: 'success', summary: '创建成功', life: 3000 })
        } else if (editingFeed.value) {
            await $fetch(`/api/feeds/${editingFeed.value.id}`, { method: 'PUT', body: form.value })
            toast.add({ severity: 'success', summary: '更新成功', life: 3000 })
        }
        dialogVisible.value = false
        await loadFeeds()
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : '保存失败'
        toast.add({ severity: 'error', summary: '保存失败', detail: message, life: 3000 })
    } finally {
        saving.value = false
    }
}

async function toggleEnabled(feed: FeedItem) {
    try {
        await $fetch(`/api/feeds/${feed.id}`, {
            method: 'PUT',
            body: { isEnabled: feed.isEnabled },
        })
    } catch (error: unknown) {
        feed.isEnabled = !feed.isEnabled
        const message = error instanceof Error ? error.message : '更新失败'
        toast.add({ severity: 'error', summary: '更新失败', detail: message, life: 3000 })
    }
}

async function refreshFeed(feed: FeedItem) {
    refreshingId.value = feed.id
    try {
        const res = await $fetch<ApiEnvelope<{ newArticleCount: number, skippedCount: number }>>(
            `/api/feeds/${feed.id}/refresh`,
            { method: 'POST' },
        )
        toast.add({
            severity: 'success',
            summary: '刷新完成',
            detail: `新增 ${res.data.newArticleCount} 篇，跳过 ${res.data.skippedCount} 篇`,
            life: 3000,
        })
        await loadFeeds()
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : '刷新失败'
        toast.add({ severity: 'error', summary: '刷新失败', detail: message, life: 5000 })
    } finally {
        refreshingId.value = ''
    }
}

async function deleteFeed(feed: FeedItem) {
    try {
        await $fetch(`/api/feeds/${feed.id}`, { method: 'DELETE' })
        toast.add({ severity: 'success', summary: '删除成功', life: 3000 })
        await loadFeeds()
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : '删除失败'
        toast.add({ severity: 'error', summary: '删除失败', detail: message, life: 3000 })
    }
}

function formatCron(cron: string): string {
    return RSS_CRON_OPTIONS.find((option) => option.value === cron)?.label ?? cron
}

onMounted(() => {
    loadFeeds()
    loadCategories()
})
</script>

<template>
    <div class="feeds-page">
        <div class="page-header">
            <h2>订阅管理</h2>
            <Button
                label="添加订阅"
                icon="pi pi-plus"
                @click="openCreate"
            />
        </div>

        <Card>
            <template #content>
                <DataTable
                    :value="feeds"
                    :loading="loading"
                    striped-rows
                    size="small"
                >
                    <Column field="title" header="标题">
                        <template #body="{data}">
                            <div class="feed-title">
                                <i class="pi pi-rss" />
                                <span>{{ data.title || data.url }}</span>
                            </div>
                        </template>
                    </Column>
                    <Column field="url" header="URL">
                        <template #body="{data}">
                            <span class="feed-url">{{ data.url }}</span>
                        </template>
                    </Column>
                    <Column header="分类">
                        <template #body="{data}">
                            <Tag
                                v-if="data.categoryId"
                                :value="categories.find((c) => c.id === data.categoryId)?.name ?? '未知'"
                                severity="secondary"
                            />
                            <span v-else class="muted">未分类</span>
                        </template>
                    </Column>
                    <Column header="频率">
                        <template #body="{data}">
                            {{ formatCron(data.cron) }}
                        </template>
                    </Column>
                    <Column header="状态">
                        <template #body="{data}">
                            <Tag
                                v-if="data.lastErrorMessage"
                                :value="'错误'"
                                severity="danger"
                                :title="data.lastErrorMessage"
                            />
                            <Tag
                                v-else-if="data.lastFetchedAt"
                                :value="'正常'"
                                severity="success"
                            />
                            <Tag
                                v-else
                                :value="'未抓取'"
                                severity="secondary"
                            />
                        </template>
                    </Column>
                    <Column header="启用">
                        <template #body="{data}">
                            <InputSwitch
                                :model-value="data.isEnabled"
                                @update:model-value="(value: boolean) => {
                                    data.isEnabled = value; toggleEnabled(data)
                                }"
                            />
                        </template>
                    </Column>
                    <Column header="全文" style="width: 80px">
                        <template #body="{data}">
                            <i
                                v-if="data.isFullText"
                                class="pi pi-check"
                                style="color: var(--primary-color)"
                            />
                        </template>
                    </Column>
                    <Column header="操作" style="width: 200px">
                        <template #body="{data}">
                            <Button
                                icon="pi pi-refresh"
                                text
                                rounded
                                :loading="refreshingId === data.id"
                                title="手动刷新"
                                @click="refreshFeed(data)"
                            />
                            <Button
                                icon="pi pi-pencil"
                                text
                                rounded
                                title="编辑"
                                @click="openEdit(data)"
                            />
                            <Button
                                icon="pi pi-trash"
                                text
                                rounded
                                severity="danger"
                                title="删除"
                                @click="deleteFeed(data)"
                            />
                        </template>
                    </Column>
                </DataTable>
            </template>
        </Card>

        <Dialog
            v-model:visible="dialogVisible"
            :header="dialogMode === 'create' ? '添加订阅' : '编辑订阅'"
            modal
            :style="{width: '480px'}"
        >
            <div class="form-grid">
                <div class="field">
                    <label>URL *</label>
                    <InputText
                        v-model="form.url"
                        placeholder="https://example.com/feed.xml"
                        class="w-full"
                        :disabled="dialogMode === 'edit'"
                    />
                </div>
                <div class="field">
                    <label>标题</label>
                    <InputText
                        v-model="form.title"
                        placeholder="留空则抓取后自动填充"
                        class="w-full"
                    />
                </div>
                <div class="field">
                    <label>抓取频率</label>
                    <Select
                        v-model="form.cron"
                        :options="RSS_CRON_OPTIONS"
                        option-label="label"
                        option-value="value"
                        class="w-full"
                    />
                </div>
                <div class="field">
                    <label>分类</label>
                    <Select
                        v-model="form.categoryId"
                        :options="[{id: null, name: '未分类'}, ...categories]"
                        option-label="name"
                        option-value="id"
                        class="w-full"
                    />
                </div>
                <div class="field-row">
                    <label class="inline-label">启用</label>
                    <InputSwitch v-model="form.isEnabled" />
                </div>
                <div class="field-row">
                    <label class="inline-label">自动抓取全文</label>
                    <InputSwitch v-model="form.isFullText" />
                </div>
            </div>
            <template #footer>
                <Button
                    label="取消"
                    severity="secondary"
                    text
                    @click="dialogVisible = false"
                />
                <Button
                    label="保存"
                    :loading="saving"
                    @click="saveFeed"
                />
            </template>
        </Dialog>
    </div>
</template>

<style scoped>
.feeds-page {
    max-width: 1200px;
    margin: 0 auto;
}

.page-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 1rem;
}

.page-header h2 {
    font-size: 1.25rem;
}

.feed-title {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    font-weight: 500;
}

.feed-url {
    color: var(--text-color-secondary);
    word-break: break-all;
}

.muted {
    color: var(--text-color-secondary);
}

.form-grid {
    display: flex;
    flex-direction: column;
    gap: 1rem;
}

.field {
    display: flex;
    flex-direction: column;
    gap: 0.375rem;
}

.field label {
    font-size: 0.875rem;
    color: var(--text-color-secondary);
}

.field-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
}

.inline-label {
    font-size: 0.875rem;
    color: var(--text-color-secondary);
}

.w-full {
    width: 100%;
}
</style>
