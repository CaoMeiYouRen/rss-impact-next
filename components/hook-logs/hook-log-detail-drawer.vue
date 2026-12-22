<script setup lang="ts">
interface HookLogDetail {
    id: string
    type: string
    status: string
    statusCode?: number | null
    statusText?: string | null
    retryCount: number
    data?: unknown
    headers?: unknown
    hook?: { id: string, name: string, type: string } | null
    feed?: { id: string, title: string, url: string } | null
    articles: { id: string, title?: string | null, link?: string | null }[]
    createdAt: string
    updatedAt: string
}

const props = defineProps<{
    log: HookLogDetail | null
    loading?: boolean
}>()
const open = defineModel<boolean>('open', { default: false })
const { t, locale } = useI18n()

function formatDate(value?: string | null): string {
    if (!value) {
        return '—'
    }
    const date = new Date(value)
    return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString(locale.value)
}

function formatJson(value: unknown): string {
    if (value === null || value === undefined) {
        return t('hookLogs.noData')
    }
    if (typeof value === 'string') {
        try {
            return JSON.stringify(JSON.parse(value), null, 2)
        } catch {
            return value
        }
    }
    try {
        return JSON.stringify(value, null, 2)
    } catch {
        return String(value)
    }
}

function statusTone(status: string): 'success' | 'danger' | 'warning' {
    if (status === 'success') {
        return 'success'
    }
    if (status === 'fail') {
        return 'danger'
    }
    return 'warning'
}
</script>

<template>
    <CaomeiDrawer
        v-model:open="open"
        position="right"
        size="lg"
        :title="t('hookLogs.detailTitle')"
    >
        <CaomeiSkeleton
            v-if="loading"
            variant="rectangular"
            :height="180"
        />
        <div v-else-if="props.log" class="detail">
            <p class="hint">
                {{ t('hookLogs.truncatedHint') }}
            </p>
            <dl class="meta-grid">
                <div>
                    <dt>{{ t('hookLogs.fieldType') }}</dt>
                    <dd>{{ t(`hookLogs.type.${props.log.type}`) }}</dd>
                </div>
                <div>
                    <dt>{{ t('hookLogs.fieldStatus') }}</dt>
                    <dd>
                        <CaomeiTag :tone="statusTone(props.log.status)" size="sm">
                            {{ t(`hookLogs.status.${props.log.status}`) }}
                        </CaomeiTag>
                    </dd>
                </div>
                <div>
                    <dt>{{ t('hookLogs.fieldCode') }}</dt>
                    <dd>{{ props.log.statusCode ?? '—' }} {{ props.log.statusText ?? '' }}</dd>
                </div>
                <div>
                    <dt>{{ t('hookLogs.fieldRetry') }}</dt>
                    <dd>{{ props.log.retryCount }}</dd>
                </div>
                <div>
                    <dt>{{ t('hookLogs.fieldHook') }}</dt>
                    <dd>{{ props.log.hook?.name || '—' }}</dd>
                </div>
                <div>
                    <dt>{{ t('hookLogs.fieldFeed') }}</dt>
                    <dd>{{ props.log.feed?.title || '—' }}</dd>
                </div>
                <div>
                    <dt>{{ t('hookLogs.fieldCreated') }}</dt>
                    <dd>{{ formatDate(props.log.createdAt) }}</dd>
                </div>
                <div>
                    <dt>{{ t('hookLogs.fieldUpdated') }}</dt>
                    <dd>{{ formatDate(props.log.updatedAt) }}</dd>
                </div>
            </dl>

            <section class="detail-section">
                <h3>{{ t('hookLogs.fieldHeaders') }}</h3>
                <pre class="code-block">{{ formatJson(props.log.headers) }}</pre>
            </section>
            <section class="detail-section">
                <h3>{{ t('hookLogs.fieldData') }}</h3>
                <pre class="code-block">{{ formatJson(props.log.data) }}</pre>
            </section>
            <section class="detail-section">
                <h3>{{ t('hookLogs.fieldArticles') }}</h3>
                <CaomeiEmpty v-if="!props.log.articles.length" :title="t('hookLogs.noArticles')" />
                <ul v-else class="article-list">
                    <li v-for="article in props.log.articles" :key="article.id">
                        <a
                            v-if="article.link && /^https?:\/\//i.test(article.link)"
                            :href="article.link"
                            target="_blank"
                            rel="noopener noreferrer"
                        >{{ article.title || article.link }}</a>
                        <span v-else>{{ article.title || article.id }}</span>
                    </li>
                </ul>
            </section>
            <div class="actions">
                <CaomeiButton variant="secondary" @click="open = false">
                    {{ t('actions.close') }}
                </CaomeiButton>
            </div>
        </div>
    </CaomeiDrawer>
</template>

<style scoped>
.detail {
    display: flex;
    flex-direction: column;
    gap: 1rem;
}

.hint {
    margin: 0;
    padding: 0.5rem 0.75rem;
    border-radius: var(--caomei-radius-md);
    background-color: var(--caomei-color-bg-elevated);
    color: var(--caomei-color-text-muted);
    font-size: var(--caomei-font-size-sm);
}

.meta-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.75rem;
    margin: 0;
}

.meta-grid > div {
    display: flex;
    flex-direction: column;
    gap: 0.125rem;
}

.meta-grid dt {
    color: var(--caomei-color-text-muted);
    font-size: var(--caomei-font-size-sm);
}

.meta-grid dd {
    margin: 0;
    overflow-wrap: anywhere;
}

.detail-section h3 {
    margin: 0 0 0.375rem;
    font-size: var(--caomei-font-size-md);
}

.code-block {
    margin: 0;
    padding: 0.75rem;
    max-height: 280px;
    overflow: auto;
    border-radius: var(--caomei-radius-md);
    background-color: var(--caomei-color-bg-elevated);
    font-family: var(--caomei-font-family-mono, monospace);
    font-size: var(--caomei-font-size-sm);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
}

.article-list {
    display: flex;
    flex-direction: column;
    gap: 0.375rem;
    margin: 0;
    padding-left: 1.25rem;
}

.actions {
    display: flex;
    justify-content: flex-end;
}

@media (width <= 640px) {
    .meta-grid {
        grid-template-columns: minmax(0, 1fr);
    }
}
</style>
