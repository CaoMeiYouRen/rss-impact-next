<script setup lang="ts">
import { Folder, Pencil, Plus, Trash2 } from '@lucide/vue'
import type { DataTableColumn } from 'caomei-ui'

interface CategoryItem {
    id: string
    name: string
    description?: string | null
    createdAt: string
}

interface ApiEnvelope<T> {
    code: number
    message: string
    data: T
}

const { t } = useI18n()
const toast = useToast()
const confirmDialog = useConfirm()

const categories = ref<CategoryItem[]>([])
const loading = ref(false)
const loadError = ref('')
const dialogOpen = ref(false)
const dialogMode = ref<'create' | 'edit'>('create')
const editing = ref<CategoryItem | null>(null)
const saving = ref(false)
const formName = ref('')
const formDescription = ref('')

const columns = computed<DataTableColumn<CategoryItem>[]>(() => [
    { key: 'name', header: t('categories.nameLabel') },
    { key: 'description', header: t('categories.descLabel') },
    { key: 'actions', header: '', width: '110px', align: 'right' },
])

function errorText(error: unknown, fallback: string): string {
    const status = (error as { statusCode?: number, status?: number })?.statusCode ?? (error as { status?: number })?.status
    if (status === 409) {
        return t('categories.nameRequired')
    }
    const message = (error as { data?: { message?: string } })?.data?.message
    return typeof message === 'string' && message ? message : fallback
}

async function load(): Promise<void> {
    loading.value = true
    loadError.value = ''
    try {
        const res = await $fetch<ApiEnvelope<CategoryItem[]>>('/api/categories')
        categories.value = res.data
    } catch {
        loadError.value = t('categories.loadFailed')
    } finally {
        loading.value = false
    }
}

function openCreate(): void {
    dialogMode.value = 'create'
    editing.value = null
    formName.value = ''
    formDescription.value = ''
    dialogOpen.value = true
}

function openEdit(category: CategoryItem): void {
    dialogMode.value = 'edit'
    editing.value = category
    formName.value = category.name
    formDescription.value = category.description ?? ''
    dialogOpen.value = true
}

function validateName(value: unknown): string {
    return typeof value === 'string' && value.trim() ? '' : t('categories.nameRequired')
}

async function onSubmit(): Promise<void> {
    if (saving.value) {
        return
    }
    saving.value = true
    try {
        const payload = { name: formName.value.trim(), description: formDescription.value.trim() || null }
        if (dialogMode.value === 'edit' && editing.value) {
            await $fetch(`/api/categories/${editing.value.id}`, { method: 'PUT', body: payload })
        } else {
            await $fetch('/api/categories', { method: 'POST', body: payload })
        }
        toast.success(t('categories.saved'))
        dialogOpen.value = false
        await load()
    } catch (error: unknown) {
        toast.danger({ title: t('categories.saveFailed'), description: errorText(error, t('categories.saveFailed')) })
    } finally {
        saving.value = false
    }
}

async function onDelete(category: CategoryItem): Promise<void> {
    const confirmed = await confirmDialog.confirm({
        title: t('categories.deleteTitle'),
        description: t('categories.deleteDesc'),
        confirmLabel: t('actions.delete'),
        cancelLabel: t('actions.cancel'),
        tone: 'danger',
    })
    if (!confirmed) {
        return
    }
    try {
        await $fetch(`/api/categories/${category.id}`, { method: 'DELETE' })
        toast.success(t('categories.deleteSuccess'))
        await load()
    } catch {
        toast.danger({ title: t('categories.deleteFailed') })
    }
}

useHead(() => ({ title: `${t('categories.title')} - ${t('app.title')}` }))
onMounted(load)
</script>

<template>
    <div class="page">
        <header class="page-heading">
            <div>
                <h1>{{ t('categories.title') }}</h1>
                <p>{{ t('categories.subtitle') }}</p>
            </div>
            <CaomeiButton variant="primary" @click="openCreate">
                <template #icon>
                    <Plus aria-hidden="true" />
                </template>
                {{ t('categories.new') }}
            </CaomeiButton>
        </header>

        <CaomeiMessage
            v-if="loadError"
            tone="danger"
            role="alert"
            :title="t('categories.loadFailed')"
            :description="loadError"
        >
            <template #actions>
                <CaomeiButton
                    variant="secondary"
                    size="sm"
                    @click="load"
                >
                    {{ t('actions.retry') }}
                </CaomeiButton>
            </template>
        </CaomeiMessage>

        <div class="desktop-table">
            <CaomeiDataTable
                :data="categories"
                :columns="columns"
                row-key="id"
                :loading="loading"
                :empty-text="t('categories.empty')"
                :caption="t('categories.title')"
                striped
            >
                <template #cell-name="{row}">
                    <span class="name-cell"><Folder :size="18" aria-hidden="true" />{{ row.name }}</span>
                </template>
                <template #cell-description="{row}">
                    <span class="muted">{{ row.description || '—' }}</span>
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

        <div class="mobile-cards">
            <CaomeiSkeleton
                v-if="loading"
                variant="rectangular"
                :height="100"
            />
            <CaomeiEmpty v-else-if="categories.length === 0" :title="t('categories.empty')" />
            <article
                v-for="row in categories"
                v-else
                :key="row.id"
                class="card"
            >
                <div class="card-head">
                    <strong class="name-cell"><Folder :size="18" aria-hidden="true" />{{ row.name }}</strong>
                    <div class="row-actions">
                        <CaomeiButton
                            icon-only
                            variant="ghost"
                            :label="t('actions.edit')"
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
                            @click="onDelete(row)"
                        >
                            <template #icon>
                                <Trash2 aria-hidden="true" />
                            </template>
                        </CaomeiButton>
                    </div>
                </div>
                <p class="muted">
                    {{ row.description || '—' }}
                </p>
            </article>
        </div>

        <CaomeiDialog
            v-model:open="dialogOpen"
            :title="dialogMode === 'edit' ? t('categories.formEdit') : t('categories.formCreate')"
            size="sm"
        >
            <CaomeiForm
                novalidate
                class="form"
                @submit="onSubmit"
            >
                <CaomeiFormItem
                    :label="t('categories.nameLabel')"
                    name="name"
                    :model-value="formName"
                    :validate="validateName"
                    required
                >
                    <template #default="field">
                        <CaomeiInput
                            :id="field.id"
                            v-model="formName"
                            :name="field.name"
                            :placeholder="t('categories.namePlaceholder')"
                            :invalid="field.invalid"
                            :aria-labelledby="field['aria-labelledby']"
                            :aria-describedby="field['aria-describedby']"
                            :aria-required="field['aria-required']"
                        />
                    </template>
                </CaomeiFormItem>
                <CaomeiFormItem :label="t('categories.descLabel')" name="description">
                    <template #default="field">
                        <CaomeiTextarea
                            :id="field.id"
                            v-model="formDescription"
                            :name="field.name"
                            :rows="3"
                            :placeholder="t('categories.descPlaceholder')"
                            :aria-labelledby="field['aria-labelledby']"
                        />
                    </template>
                </CaomeiFormItem>
                <div class="form-actions">
                    <CaomeiButton
                        variant="secondary"
                        type="button"
                        @click="dialogOpen = false"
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
        </CaomeiDialog>
    </div>
</template>

<style scoped>
.page {
    display: flex;
    flex-direction: column;
    gap: 1rem;
    max-width: 900px;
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
    line-height: 1.25;
}

.page-heading p {
    margin: 0;
    color: var(--caomei-color-text-muted);
    font-size: var(--caomei-font-size-md);
}

.name-cell {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    font-weight: 500;
}

.muted {
    margin: 0;
    color: var(--caomei-color-text-muted);
    overflow-wrap: anywhere;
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
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
}

.form {
    display: flex;
    flex-direction: column;
    gap: 1rem;
}

.form-actions {
    display: flex;
    justify-content: flex-end;
    gap: 0.5rem;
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
