<script setup lang="ts">
import { useToast } from 'primevue/usetoast'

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

const articles = ref<ArticleItem[]>([])
const feeds = ref<FeedItem[]>([])
const total = ref(0)
const page = ref(1)
const limit = ref(20)
const loading = ref(false)
const selected = ref<ArticleItem[]>([])

const filterFeedId = ref<string | null>(null)
const filterIsRead = ref<string | null>(null)
const filterKeyword = ref('')

const readingArticle = ref<ArticleDetail | null>(null)
const detailDialogVisible = ref(false)
const detailLoading = ref(false)

async function loadArticles() {
    loading.value = true
    try {
        const query: Record<string, string | number> = { page: page.value, limit: limit.value }
        if (filterFeedId.value) {
            query.feedId = filterFeedId.value
        }
        if (filterIsRead.value !== null) {
            query.isRead = filterIsRead.value
        }
        if (filterKeyword.value.trim()) {
            query.keyword = filterKeyword.value.trim()
        }
        const res = await $fetch<ApiEnvelope<Paginated<ArticleItem>>>('/api/articles', { query })
        articles.value = res.data.items
        total.value = res.data.total
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : '加载失败'
        toast.add({ severity: 'error', summary: '加载失败', detail: message, life: 3000 })
    } finally {
        loading.value = false
    }
}

async function loadFeeds() {
    try {
        const res = await $fetch<ApiEnvelope<Paginated<FeedItem>>>('/api/feeds', { query: { limit: 100 } })
        feeds.value = res.data.items
    } catch {
        feeds.value = []
    }
}

function applyFilters() {
    page.value = 1
    loadArticles()
}

async function openDetail(article: ArticleItem) {
    readingArticle.value = article
    detailDialogVisible.value = true
    detailLoading.value = true
    try {
        const res = await $fetch<ApiEnvelope<ArticleDetail>>(`/api/articles/${article.id}`)
        readingArticle.value = res.data
        if (!article.isRead) {
            article.isRead = true
            await $fetch(`/api/articles/${article.id}/read`, {
                method: 'PUT',
                body: { isRead: true },
            })
        }
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : '加载失败'
        toast.add({ severity: 'error', summary: '加载失败', detail: message, life: 3000 })
    } finally {
        detailLoading.value = false
    }
}

async function toggleRead(article: ArticleItem) {
    const isRead = !article.isRead
    try {
        await $fetch(`/api/articles/${article.id}/read`, {
            method: 'PUT',
            body: { isRead },
        })
        article.isRead = isRead
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : '更新失败'
        toast.add({ severity: 'error', summary: '更新失败', detail: message, life: 3000 })
    }
}

async function batchMarkRead(isRead: boolean) {
    const ids = selected.value.map((article) => article.id)
    if (ids.length === 0) {
        return
    }
    try {
        const res = await $fetch<ApiEnvelope<{ updatedCount: number }>>('/api/articles/read', {
            method: 'PUT',
            body: { ids, isRead },
        })
        toast.add({ severity: 'success', summary: '更新成功', detail: `已更新 ${res.data.updatedCount} 篇`, life: 3000 })
        selected.value = []
        await loadArticles()
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : '更新失败'
        toast.add({ severity: 'error', summary: '更新失败', detail: message, life: 3000 })
    }
}

async function deleteArticle(article: ArticleItem) {
    try {
        await $fetch(`/api/articles/${article.id}`, { method: 'DELETE' })
        toast.add({ severity: 'success', summary: '删除成功', life: 3000 })
        await loadArticles()
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : '删除失败'
        toast.add({ severity: 'error', summary: '删除失败', detail: message, life: 3000 })
    }
}

function formatDate(value?: string | null): string {
    if (!value) {
        return '—'
    }
    return new Date(value).toLocaleString('zh-CN', { hour12: false })
}

onMounted(() => {
    loadArticles()
    loadFeeds()
})
</script>

<template>
    <div class="articles-page">
        <div class="page-header">
            <h2>文章列表</h2>
            <div class="header-actions">
                <Button
                    label="标记已读"
                    icon="pi pi-check"
                    severity="secondary"
                    text
                    :disabled="selected.length === 0"
                    @click="batchMarkRead(true)"
                />
                <Button
                    label="标记未读"
                    icon="pi pi-times"
                    severity="secondary"
                    text
                    :disabled="selected.length === 0"
                    @click="batchMarkRead(false)"
                />
            </div>
        </div>

        <Card>
            <template #content>
                <div class="filter-bar">
                    <Select
                        v-model="filterFeedId"
                        :options="[{id: null, title: '全部订阅源'}, ...feeds]"
                        option-label="title"
                        option-value="id"
                        placeholder="全部订阅源"
                        class="filter-item"
                        @update:model-value="applyFilters"
                    />
                    <Select
                        v-model="filterIsRead"
                        :options="[
                            {value: null, label: '全部状态'},
                            {value: 'true', label: '已读'},
                            {value: 'false', label: '未读'}
                        ]"
                        option-label="label"
                        option-value="value"
                        placeholder="全部状态"
                        class="filter-item"
                        @update:model-value="applyFilters"
                    />
                    <InputText
                        v-model="filterKeyword"
                        placeholder="搜索标题"
                        class="filter-item"
                        @keyup.enter="applyFilters"
                    />
                    <Button
                        icon="pi pi-search"
                        text
                        rounded
                        title="搜索"
                        @click="applyFilters"
                    />
                </div>

                <DataTable
                    v-model:selection="selected"
                    :value="articles"
                    :loading="loading"
                    striped-rows
                    size="small"
                    selection-mode="multiple"
                    data-key="id"
                >
                    <Column selection-mode="multiple" header-style="width: 3rem" />
                    <Column header="标题">
                        <template #body="{data}">
                            <div
                                class="article-title"
                                :class="{unread: !data.isRead}"
                                @click="openDetail(data)"
                            >
                                <span class="dot" :class="{unread: !data.isRead}" />
                                {{ data.title || '(无标题)' }}
                            </div>
                        </template>
                    </Column>
                    <Column header="订阅源">
                        <template #body="{data}">
                            <span class="muted">
                                {{ feeds.find((f) => f.id === data.feedId)?.title ?? '—' }}
                            </span>
                        </template>
                    </Column>
                    <Column header="作者">
                        <template #body="{data}">
                            <span class="muted">{{ data.author || '—' }}</span>
                        </template>
                    </Column>
                    <Column header="发布时间">
                        <template #body="{data}">
                            <span class="muted">{{ formatDate(data.pubDate) }}</span>
                        </template>
                    </Column>
                    <Column header="状态" style="width: 90px">
                        <template #body="{data}">
                            <Tag :value="data.isRead ? '已读' : '未读'" :severity="data.isRead ? 'secondary' : 'info'" />
                        </template>
                    </Column>
                    <Column header="操作" style="width: 130px">
                        <template #body="{data}">
                            <Button
                                icon="pi pi-book"
                                text
                                rounded
                                title="阅读"
                                @click="openDetail(data)"
                            />
                            <Button
                                :icon="data.isRead ? 'pi pi-times' : 'pi pi-check'"
                                text
                                rounded
                                :title="data.isRead ? '标记未读' : '标记已读'"
                                @click="toggleRead(data)"
                            />
                            <Button
                                icon="pi pi-trash"
                                text
                                rounded
                                severity="danger"
                                title="删除"
                                @click="deleteArticle(data)"
                            />
                        </template>
                    </Column>
                </DataTable>

                <div class="pagination">
                    <Paginator
                        :rows="limit"
                        :total-records="total"
                        :first="(page - 1) * limit"
                        @update:first="(value: number) => {
                            page = Math.floor(value / limit) + 1; loadArticles()
                        }"
                    />
                </div>
            </template>
        </Card>

        <Dialog
            v-model:visible="detailDialogVisible"
            :header="readingArticle?.title || '文章详情'"
            modal
            :style="{width: '720px'}"
            :maximizable="true"
        >
            <div v-if="detailLoading" class="detail-loading">
                <ProgressSpinner />
            </div>
            <div v-else-if="readingArticle" class="article-detail">
                <div class="detail-meta">
                    <span v-if="readingArticle.author" class="meta-item">
                        <i class="pi pi-user" /> {{ readingArticle.author }}
                    </span>
                    <span class="meta-item">
                        <i class="pi pi-clock" /> {{ formatDate(readingArticle.pubDate) }}
                    </span>
                    <a
                        v-if="readingArticle.link"
                        :href="readingArticle.link"
                        target="_blank"
                        rel="noopener noreferrer"
                        class="meta-item"
                    >
                        <i class="pi pi-external-link" /> 原文链接
                    </a>
                </div>
                <!-- eslint-disable vue/no-v-html -- 正文已在文章详情 API 出口经 DOMPurify 清洗（RG-W01 处置：存储原文 + 出口清洗） -->
                <div
                    v-if="readingArticle.content"
                    class="article-content"
                    v-html="readingArticle.content"
                />
                <!-- eslint-enable vue/no-v-html -->
                <div v-else class="muted">
                    （无正文内容）
                </div>
            </div>
        </Dialog>
    </div>
</template>

<style scoped>
.articles-page {
    max-width: 1200px;
    margin: 0 auto;
}

.page-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 1rem;
    flex-wrap: wrap;
    gap: 0.5rem;
}

.page-header h2 {
    font-size: 1.25rem;
}

.header-actions {
    display: flex;
    gap: 0.25rem;
}

.filter-bar {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin-bottom: 1rem;
    flex-wrap: wrap;
}

.filter-item {
    min-width: 160px;
}

.article-title {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    cursor: pointer;
    font-weight: 500;
}

.article-title.unread {
    font-weight: 600;
}

.dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background-color: transparent;
    flex-shrink: 0;
}

.dot.unread {
    background-color: var(--primary-color);
}

.muted {
    color: var(--text-color-secondary);
}

.pagination {
    margin-top: 1rem;
}

.detail-loading {
    display: flex;
    justify-content: center;
    padding: 2rem;
}

.detail-meta {
    display: flex;
    gap: 1rem;
    flex-wrap: wrap;
    margin-bottom: 1rem;
    font-size: 0.875rem;
    color: var(--text-color-secondary);
}

.meta-item {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
}

.article-content {
    line-height: 1.75;
    word-break: break-word;
}

.article-content :deep(img) {
    max-width: 100%;
}

.article-content :deep(pre) {
    overflow-x: auto;
    padding: 0.75rem;
    border-radius: 6px;
    background-color: var(--surface-hover-color);
}

.article-content :deep(blockquote) {
    border-left: 3px solid var(--border-color);
    padding-left: 0.75rem;
    color: var(--text-color-secondary);
}
</style>
