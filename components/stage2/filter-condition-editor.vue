<script setup lang="ts">
interface FilterValue {
    [key: string]: string | number | undefined
}

const props = defineProps<{
    modelValue: FilterValue
    mode: 'filter' | 'filterout'
}>()

const emit = defineEmits<{
    (e: 'update:modelValue', value: FilterValue): void
}>()

const { t } = useI18n()

const filterFields = ['limit', 'time', 'link', 'title', 'content', 'summary', 'author', 'categories', 'enclosureUrl', 'enclosureType', 'enclosureLength']
const filterOutFields = ['link', 'title', 'content', 'summary', 'author', 'categories', 'enclosureUrl', 'enclosureType']
const numericFields = new Set(['limit', 'time'])

const fieldLabels: Record<string, string> = {
    limit: 'hooks.filters.limit',
    time: 'hooks.filters.time',
    link: 'hooks.filters.link',
    title: 'hooks.filters.titleField',
    content: 'hooks.filters.content',
    summary: 'hooks.filters.summary',
    author: 'hooks.filters.author',
    categories: 'hooks.filters.categories',
    enclosureUrl: 'hooks.filters.enclosureUrl',
    enclosureType: 'hooks.filters.enclosureType',
    enclosureLength: 'hooks.filters.enclosureLength',
}

const fields = computed(() => (props.mode === 'filter' ? filterFields : filterOutFields))

function valueFor(key: string): string {
    const value = props.modelValue?.[key]
    return value === undefined || value === null ? '' : String(value)
}

function updateField(key: string, raw: string | number | undefined): void {
    const text = raw === undefined ? '' : String(raw).trim()
    const next: FilterValue = { ...props.modelValue }
    if (!text) {
        delete next[key]
    } else if (numericFields.has(key)) {
        const numeric = Number(text)
        if (Number.isFinite(numeric) && numeric >= 0) {
            next[key] = Math.trunc(numeric)
        }
    } else {
        next[key] = text
    }
    emit('update:modelValue', next)
}
</script>

<template>
    <fieldset class="filter-editor">
        <legend>{{ mode === 'filter' ? t('hooks.sectionFilter') : t('hooks.sectionFilterout') }}</legend>
        <p v-if="mode === 'filterout'" class="muted">
            {{ t('hooks.filters.filterOutHint') }}
        </p>
        <div class="filter-grid">
            <label
                v-for="field in fields"
                :key="field"
                class="filter-field"
            >
                <span>{{ t(fieldLabels[field] ?? field) }}</span>
                <CaomeiInput
                    :name="`${mode}-${field}`"
                    :model-value="valueFor(field)"
                    :placeholder="t('hooks.filters.placeholder')"
                    @update:model-value="updateField(field, $event)"
                />
            </label>
        </div>
    </fieldset>
</template>

<style scoped>
.filter-editor {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    margin: 0;
    padding: 0.75rem;
    border: 1px solid var(--caomei-color-border);
    border-radius: var(--caomei-radius-md);
}

.filter-editor legend {
    padding: 0 0.25rem;
    font-weight: 600;
}

.muted {
    margin: 0;
    color: var(--caomei-color-text-muted);
    font-size: var(--caomei-font-size-sm);
}

.filter-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.75rem;
}

.filter-field {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    font-size: var(--caomei-font-size-sm);
}

@media (width <= 640px) {
    .filter-grid {
        grid-template-columns: minmax(0, 1fr);
    }
}
</style>
