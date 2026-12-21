<script setup lang="ts">
interface PreviewData {
    url: string
    title: string
    description: string
    link: string
    imageUrl: string
    itemCount: number
    latestItems: { title: string, link: string, pubDate?: string | null }[]
}

const emit = defineEmits<{ created: [] }>()
const { t } = useI18n()
const toast = useToast()

const url = ref('')
const preview = ref<PreviewData | null>(null)
const loading = ref(false)
const creating = ref(false)
const errorMessage = ref('')

function validateUrl(value: unknown): string {
    const text = typeof value === 'string' ? value.trim() : ''
    return /^https?:\/\/.+/i.test(text) ? '' : t('feeds.urlRequired')
}

async function onPreview(): Promise<void> {
    const valid = validateUrl(url.value)
    if (valid) {
        errorMessage.value = valid
        preview.value = null
        return
    }
    loading.value = true
    errorMessage.value = ''
    preview.value = null
    try {
        const res = await $fetch<{ data: PreviewData }>('/api/feeds/preview', {
            method: 'POST',
            body: { url: url.value.trim() },
        })
        preview.value = res.data
    } catch (error: unknown) {
        const message = (error as { data?: { message?: string } })?.data?.message
        errorMessage.value = typeof message === 'string' && message ? message : t('feeds.previewError')
    } finally {
        loading.value = false
    }
}

async function onCreate(): Promise<void> {
    if (!preview.value || creating.value) {
        return
    }
    creating.value = true
    errorMessage.value = ''
    try {
        await $fetch('/api/feeds', {
            method: 'POST',
            body: { url: preview.value.url || url.value.trim(), title: preview.value.title || undefined, isEnabled: true },
        })
        toast.success(t('feeds.saved'))
        url.value = ''
        preview.value = null
        emit('created')
    } catch (error: unknown) {
        const status = (error as { statusCode?: number, status?: number })?.statusCode ?? (error as { status?: number })?.status
        const message = (error as { data?: { message?: string } })?.data?.message
        errorMessage.value = status === 409 ? t('feeds.duplicate') : (typeof message === 'string' && message ? message : t('feeds.saveFailed'))
    } finally {
        creating.value = false
    }
}
</script>

<template>
    <CaomeiCard
        as="section"
        class="quick-card"
        :title="t('feeds.quickAddTitle')"
    >
        <p class="quick-hint">
            {{ t('feeds.quickAddHint') }}
        </p>
        <CaomeiForm novalidate @submit="onPreview">
            <div class="quick-row">
                <CaomeiFormItem
                    :label="t('feeds.urlLabel')"
                    name="quickUrl"
                    :model-value="url"
                    :validate="validateUrl"
                    required
                    class="quick-field"
                >
                    <template #default="field">
                        <CaomeiInput
                            :id="field.id"
                            v-model="url"
                            :name="field.name"
                            type="url"
                            :placeholder="t('feeds.urlPlaceholder')"
                            :invalid="field.invalid"
                            :aria-labelledby="field['aria-labelledby']"
                            :aria-describedby="field['aria-describedby']"
                            :aria-required="field['aria-required']"
                            @enter="onPreview"
                        />
                    </template>
                </CaomeiFormItem>
                <CaomeiButton
                    type="submit"
                    variant="secondary"
                    :loading="loading"
                    :disabled="loading"
                    class="quick-button"
                >
                    {{ loading ? t('feeds.previewing') : t('feeds.preview') }}
                </CaomeiButton>
            </div>
        </CaomeiForm>

        <CaomeiMessage
            v-if="errorMessage"
            tone="danger"
            role="alert"
            :title="t('feeds.previewError')"
            :description="errorMessage"
        />

        <div
            v-if="preview"
            class="preview-box"
            data-testid="feed-preview"
        >
            <div class="preview-head">
                <img
                    v-if="preview.imageUrl"
                    :src="preview.imageUrl"
                    alt=""
                    class="preview-icon"
                >
                <div>
                    <h3>{{ preview.title || preview.url }}</h3>
                    <p v-if="preview.description" class="muted">
                        {{ preview.description }}
                    </p>
                </div>
                <CaomeiTag tone="primary" size="sm">
                    {{ t('feeds.itemCount', {count: preview.itemCount}) }}
                </CaomeiTag>
            </div>
            <div v-if="preview.latestItems.length" class="latest">
                <p class="latest-title">
                    {{ t('feeds.latestItems') }}
                </p>
                <ul>
                    <li v-for="(item, index) in preview.latestItems" :key="`${item.link}-${index}`">
                        {{ item.title || item.link }}
                    </li>
                </ul>
            </div>
            <CaomeiButton
                variant="primary"
                :loading="creating"
                :disabled="creating"
                @click="onCreate"
            >
                {{ t('feeds.confirmCreate') }}
            </CaomeiButton>
        </div>
    </CaomeiCard>
</template>

<style scoped>
.quick-card {
    margin-bottom: 1rem;
}

.quick-hint {
    margin: 0 0 0.75rem;
    color: var(--caomei-color-text-muted);
    font-size: var(--caomei-font-size-sm);
}

.quick-row {
    display: flex;
    align-items: flex-end;
    gap: 0.75rem;
    flex-wrap: wrap;
}

.quick-field {
    flex: 1 1 260px;
    min-width: 0;
}

.quick-button {
    margin-bottom: 0.25rem;
}

.preview-box {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    margin-top: 1rem;
    padding: 1rem;
    border: 1px solid var(--caomei-color-border);
    border-radius: var(--caomei-radius-md);
    background-color: var(--caomei-color-bg-elevated);
}

.preview-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 0.75rem;
}

.preview-icon {
    width: 40px;
    height: 40px;
    border-radius: var(--caomei-radius-md);
    object-fit: cover;
    flex-shrink: 0;
}

.preview-head h3 {
    margin: 0 0 0.25rem;
    font-size: var(--caomei-font-size-lg);
}

.muted {
    margin: 0;
    color: var(--caomei-color-text-muted);
    font-size: var(--caomei-font-size-sm);
    overflow-wrap: anywhere;
}

.latest-title {
    margin: 0 0 0.25rem;
    font-size: var(--caomei-font-size-sm);
    color: var(--caomei-color-text-muted);
}

.latest ul {
    margin: 0;
    padding-left: 1.25rem;
    font-size: var(--caomei-font-size-sm);
}

.preview-box > .caomei-button,
.preview-box > :last-child {
    align-self: flex-start;
}
</style>
