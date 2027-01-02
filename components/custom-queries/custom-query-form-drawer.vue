<script setup lang="ts">
interface CustomQueryItem {
    id: string
    name: string
    scope: string
    format: string
    useAiSummary: boolean
    appendAiSummary: boolean
    filter?: Record<string, string | number | undefined>
    filterout?: Record<string, string | number | undefined>
    categories?: { id: string }[]
    feeds?: { id: string }[]
}

const props = defineProps<{
    mode: 'create' | 'edit'
    query: CustomQueryItem | null
    categories: { id: string, name: string }[]
    feeds: { id: string, title: string }[]
}>()
const open = defineModel<boolean>('open', { default: false })
const emit = defineEmits<{ saved: [detail: Record<string, unknown>] }>()

const { t } = useI18n()
const toast = useToast()
const saving = ref(false)

const name = ref('')
const scope = ref('all')
const format = ref('rss2.0')
const useAiSummary = ref(false)
const appendAiSummary = ref(false)
const selectedCategoryIds = ref<(string | number)[]>([])
const selectedFeedIds = ref<(string | number)[]>([])
const filter = ref<Record<string, string | number | undefined>>({})
const filterout = ref<Record<string, string | number | undefined>>({})

const scopeOptions = computed(() => [
    { value: 'all', label: t('customQueries.scopeAll') },
    { value: 'category', label: t('customQueries.scopeCategory') },
    { value: 'feed', label: t('customQueries.scopeFeed') },
])
const formatOptions = computed(() => [
    { value: 'rss2.0', label: t('customQueries.formatRss') },
    { value: 'atom', label: t('customQueries.formatAtom') },
    { value: 'json', label: t('customQueries.formatJson') },
])
const categoryOptions = computed(() => props.categories.map((item) => ({ value: item.id, label: item.name })))
const feedOptions = computed(() => props.feeds.map((item) => ({ value: item.id, label: item.title })))

watch(open, (value) => {
    if (!value) {
        return
    }
    if (props.mode === 'edit' && props.query) {
        name.value = props.query.name
        scope.value = props.query.scope
        format.value = props.query.format
        useAiSummary.value = props.query.useAiSummary
        appendAiSummary.value = props.query.appendAiSummary
        selectedCategoryIds.value = (props.query.categories ?? []).map((item) => item.id)
        selectedFeedIds.value = (props.query.feeds ?? []).map((item) => item.id)
        filter.value = { ...(props.query.filter ?? {}) }
        filterout.value = { ...(props.query.filterout ?? {}) }
    } else {
        name.value = ''
        scope.value = 'all'
        format.value = 'rss2.0'
        useAiSummary.value = false
        appendAiSummary.value = false
        selectedCategoryIds.value = []
        selectedFeedIds.value = []
        filter.value = {}
        filterout.value = {}
    }
})

function errorMessage(error: unknown): string {
    const message = (error as { data?: { message?: string } })?.data?.message
    return typeof message === 'string' && message ? message : t('customQueries.saveFailed')
}

async function onSubmit(): Promise<void> {
    if (saving.value) {
        return
    }
    if (!name.value.trim()) {
        toast.danger({ title: t('customQueries.nameRequired') })
        return
    }
    if (scope.value === 'category' && selectedCategoryIds.value.length === 0) {
        toast.danger({ title: t('customQueries.categoriesLabel') })
        return
    }
    if (scope.value === 'feed' && selectedFeedIds.value.length === 0) {
        toast.danger({ title: t('customQueries.feedsLabel') })
        return
    }
    saving.value = true
    try {
        const payload = {
            name: name.value.trim(),
            scope: scope.value,
            format: format.value,
            useAiSummary: useAiSummary.value,
            appendAiSummary: appendAiSummary.value,
            filter: filter.value,
            filterout: filterout.value,
            categoryIds: selectedCategoryIds.value.map(String),
            feedIds: selectedFeedIds.value.map(String),
        }
        const res = props.mode === 'edit' && props.query
            ? await $fetch<{ data: Record<string, unknown> }>(`/api/custom-queries/${props.query.id}`, { method: 'PUT', body: payload })
            : await $fetch<{ data: Record<string, unknown> }>('/api/custom-queries', { method: 'POST', body: payload })
        toast.success(t('customQueries.saved'))
        open.value = false
        emit('saved', res.data)
    } catch (error: unknown) {
        toast.danger({ title: t('customQueries.saveFailed'), description: errorMessage(error) })
    } finally {
        saving.value = false
    }
}
</script>

<template>
    <CaomeiDrawer
        v-model:open="open"
        position="right"
        size="lg"
        :title="mode === 'edit' ? t('customQueries.formEdit') : t('customQueries.formCreate')"
    >
        <CaomeiForm
            novalidate
            class="cq-form"
            @submit="onSubmit"
        >
            <CaomeiFormItem
                :label="t('customQueries.nameLabel')"
                name="name"
                required
            >
                <template #default="field">
                    <CaomeiInput
                        :id="field.id"
                        v-model="name"
                        :name="field.name"
                        :placeholder="t('customQueries.namePlaceholder')"
                        :aria-labelledby="field['aria-labelledby']"
                        :aria-required="field['aria-required']"
                    />
                </template>
            </CaomeiFormItem>

            <!-- 业务性宽度覆盖：允许 Select 占满表单列宽；caomei-ui 1.9.1/1.9.2 未变更 --caomei-select-max-width 契约，保留（非上游缺陷 workaround） -->
            <div class="two-column">
                <CaomeiFormItem :label="t('customQueries.scopeLabel')" name="scope">
                    <template #default="field">
                        <CaomeiSelect
                            :id="field.id"
                            v-model="scope"
                            :name="field.name"
                            :options="scopeOptions"
                            option-label="label"
                            option-value="value"
                            :aria-labelledby="field['aria-labelledby']"
                            style="--caomei-select-max-width: none"
                        />
                    </template>
                </CaomeiFormItem>
                <CaomeiFormItem :label="t('customQueries.formatLabel')" name="format">
                    <template #default="field">
                        <CaomeiSelect
                            :id="field.id"
                            v-model="format"
                            :name="field.name"
                            :options="formatOptions"
                            option-label="label"
                            option-value="value"
                            :aria-labelledby="field['aria-labelledby']"
                            style="--caomei-select-max-width: none"
                        />
                    </template>
                </CaomeiFormItem>
            </div>

            <CaomeiFormItem
                v-if="scope === 'category'"
                :label="t('customQueries.categoriesLabel')"
                name="categoryIds"
                required
            >
                <template #default="field">
                    <CaomeiMultiSelect
                        :id="field.id"
                        v-model="selectedCategoryIds"
                        :name="field.name"
                        :options="categoryOptions"
                        option-label="label"
                        option-value="value"
                        :aria-labelledby="field['aria-labelledby']"
                    />
                </template>
            </CaomeiFormItem>

            <CaomeiFormItem
                v-if="scope === 'feed'"
                :label="t('customQueries.feedsLabel')"
                name="feedIds"
                required
            >
                <template #default="field">
                    <CaomeiMultiSelect
                        :id="field.id"
                        v-model="selectedFeedIds"
                        :name="field.name"
                        :options="feedOptions"
                        option-label="label"
                        option-value="value"
                        :aria-labelledby="field['aria-labelledby']"
                    />
                </template>
            </CaomeiFormItem>

            <div class="switch-row">
                <CaomeiSwitch v-model="useAiSummary" :label="t('customQueries.useAiSummary')" />
                <CaomeiSwitch v-model="appendAiSummary" :label="t('customQueries.appendAiSummary')" />
            </div>

            <Stage2FilterConditionEditor v-model="filter" mode="filter" />
            <Stage2FilterConditionEditor v-model="filterout" mode="filterout" />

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
.cq-form {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
}

.two-column {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.75rem;
}

.switch-row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.75rem 1rem;
}

.form-actions {
    display: flex;
    justify-content: flex-end;
    gap: 0.5rem;
    margin-top: 0.5rem;
}

@media (width <= 640px) {
    .two-column {
        grid-template-columns: minmax(0, 1fr);
    }
}
</style>
