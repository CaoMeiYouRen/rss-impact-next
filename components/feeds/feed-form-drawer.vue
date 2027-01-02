<script setup lang="ts">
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
}

const props = defineProps<{
    mode: 'create' | 'edit'
    feed: FeedItem | null
    categories: { id: string, name: string }[]
    proxies: { id: string, name: string }[]
}>()
const open = defineModel<boolean>('open', { default: false })
const emit = defineEmits<{ saved: [] }>()

const { t } = useI18n()
const toast = useToast()
const saving = ref(false)

const url = ref('')
const title = ref('')
const cron = ref('EVERY_10_MINUTES')
const categoryId = ref('')
const proxyConfigId = ref('')
const isEnabled = ref(true)
const isFullText = ref(false)

const categoryOptions = computed(() => [
    { label: t('feeds.uncategorized'), value: '' },
    ...props.categories.map((item) => ({ label: item.name, value: item.id })),
])
const proxyOptions = computed(() => [
    { label: t('feeds.noProxy'), value: '' },
    ...props.proxies.map((item) => ({ label: item.name, value: item.id })),
])
const cronOptions = computed(() => RSS_CRON_OPTIONS.map((item) => ({
    value: item.value,
    label: t(`feeds.cron.${item.value}`),
})))

watch(open, (value) => {
    if (!value) {
        return
    }
    if (props.mode === 'edit' && props.feed) {
        url.value = props.feed.url
        title.value = props.feed.title ?? ''
        cron.value = props.feed.cron
        categoryId.value = props.feed.categoryId ?? ''
        proxyConfigId.value = props.feed.proxyConfigId ?? ''
        isEnabled.value = props.feed.isEnabled
        isFullText.value = props.feed.isFullText
    } else {
        url.value = ''
        title.value = ''
        cron.value = 'EVERY_10_MINUTES'
        categoryId.value = ''
        proxyConfigId.value = ''
        isEnabled.value = true
        isFullText.value = false
    }
})

function validateUrl(value: unknown): string {
    const text = typeof value === 'string' ? value.trim() : ''
    if (!/^https?:\/\/.+/i.test(text)) {
        return t('feeds.urlRequired')
    }
    return ''
}

function errorDetail(error: unknown): string {
    const status = (error as { statusCode?: number, status?: number })?.statusCode ?? (error as { status?: number })?.status
    if (status === 409) {
        return t('feeds.duplicate')
    }
    const message = (error as { data?: { message?: string } })?.data?.message
    return typeof message === 'string' && message ? message : t('feeds.saveFailed')
}

async function onSubmit(): Promise<void> {
    if (saving.value) {
        return
    }
    saving.value = true
    try {
        const payload = {
            title: title.value.trim() || undefined,
            cron: cron.value,
            categoryId: categoryId.value || null,
            proxyConfigId: proxyConfigId.value || null,
            isEnabled: isEnabled.value,
            isFullText: isFullText.value,
        }
        if (props.mode === 'edit' && props.feed) {
            await $fetch(`/api/feeds/${props.feed.id}`, { method: 'PUT', body: payload })
        } else {
            await $fetch('/api/feeds', { method: 'POST', body: { ...payload, url: url.value.trim() } })
        }
        toast.success(t('feeds.saved'))
        open.value = false
        emit('saved')
    } catch (error: unknown) {
        toast.danger({ title: t('feeds.saveFailed'), description: errorDetail(error) })
    } finally {
        saving.value = false
    }
}
</script>

<template>
    <CaomeiDrawer
        v-model:open="open"
        position="right"
        size="md"
        :title="mode === 'edit' ? t('feeds.formEdit') : t('feeds.formCreate')"
    >
        <CaomeiForm
            novalidate
            class="feed-form"
            @submit="onSubmit"
        >
            <CaomeiFormItem
                :label="t('feeds.urlLabel')"
                name="url"
                :model-value="url"
                :validate="validateUrl"
                required
            >
                <template #default="field">
                    <CaomeiInput
                        :id="field.id"
                        v-model="url"
                        :name="field.name"
                        type="url"
                        :disabled="mode === 'edit'"
                        :placeholder="t('feeds.urlPlaceholder')"
                        :invalid="field.invalid"
                        :aria-labelledby="field['aria-labelledby']"
                        :aria-describedby="field['aria-describedby']"
                        :aria-required="field['aria-required']"
                    />
                </template>
            </CaomeiFormItem>

            <CaomeiFormItem :label="t('feeds.titleLabel')" name="title">
                <template #default="field">
                    <CaomeiInput
                        :id="field.id"
                        v-model="title"
                        :name="field.name"
                        :placeholder="t('feeds.titlePlaceholder')"
                        :aria-labelledby="field['aria-labelledby']"
                    />
                </template>
            </CaomeiFormItem>

            <!-- 业务性宽度覆盖：cron/category/proxy 三个 Select 铺满抽屉表单列宽；caomei-ui 1.9.1/1.9.2 未变更 --caomei-select-max-width 契约，保留（非上游缺陷 workaround） -->
            <CaomeiFormItem :label="t('feeds.cronLabel')" name="cron">
                <template #default="field">
                    <CaomeiSelect
                        :id="field.id"
                        v-model="cron"
                        :name="field.name"
                        :options="cronOptions"
                        option-label="label"
                        option-value="value"
                        :aria-labelledby="field['aria-labelledby']"
                        style="--caomei-select-max-width: none"
                    />
                </template>
            </CaomeiFormItem>

            <CaomeiFormItem :label="t('feeds.categoryLabel')" name="categoryId">
                <template #default="field">
                    <CaomeiSelect
                        :id="field.id"
                        v-model="categoryId"
                        :name="field.name"
                        :options="categoryOptions"
                        option-label="label"
                        option-value="value"
                        allow-empty-value
                        :aria-labelledby="field['aria-labelledby']"
                        style="--caomei-select-max-width: none"
                    />
                </template>
            </CaomeiFormItem>

            <CaomeiFormItem :label="t('feeds.proxyLabel')" name="proxyConfigId">
                <template #default="field">
                    <CaomeiSelect
                        :id="field.id"
                        v-model="proxyConfigId"
                        :name="field.name"
                        :options="proxyOptions"
                        option-label="label"
                        option-value="value"
                        allow-empty-value
                        :aria-labelledby="field['aria-labelledby']"
                        style="--caomei-select-max-width: none"
                    />
                </template>
            </CaomeiFormItem>

            <div class="switch-row">
                <CaomeiSwitch v-model="isEnabled" :label="t('feeds.enabledLabel')" />
                <CaomeiSwitch v-model="isFullText" :label="t('feeds.fullTextLabel')" />
            </div>

            <div class="form-actions">
                <CaomeiButton
                    variant="secondary"
                    type="button"
                    @click="open = false"
                >
                    {{ t('actions.cancel') }}
                </CaomeiButton>
                <CaomeiButton
                    type="submit"
                    variant="primary"
                    :loading="saving"
                    :disabled="saving"
                >
                    {{ saving ? t('actions.saving') : t('actions.save') }}
                </CaomeiButton>
            </div>
        </CaomeiForm>
    </CaomeiDrawer>
</template>

<style scoped>
.feed-form {
    display: flex;
    flex-direction: column;
    gap: 1rem;
}

.switch-row {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
}

.form-actions {
    display: flex;
    justify-content: flex-end;
    gap: 0.5rem;
    margin-top: 0.5rem;
}
</style>
