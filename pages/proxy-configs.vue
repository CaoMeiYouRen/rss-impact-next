<script setup lang="ts">
import { Globe, Pencil, Plus, Trash2 } from '@lucide/vue'
import type { DataTableColumn } from 'caomei-ui'

interface ProxyItem {
    id: string
    name: string
    url: string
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

const items = ref<ProxyItem[]>([])
const loading = ref(false)
const loadError = ref('')
const dialogOpen = ref(false)
const dialogMode = ref<'create' | 'edit'>('create')
const editing = ref<ProxyItem | null>(null)
const saving = ref(false)
const formName = ref('')
const formUrl = ref('')

const columns = computed<DataTableColumn<ProxyItem>[]>(() => [
    { key: 'name', header: t('proxy.nameLabel') },
    { key: 'url', header: t('proxy.urlLabel') },
    { key: 'actions', header: '', width: '110px', align: 'right' },
])

async function load(): Promise<void> {
    loading.value = true
    loadError.value = ''
    try {
        const res = await $fetch<ApiEnvelope<ProxyItem[]>>('/api/proxy-configs')
        items.value = res.data
    } catch {
        loadError.value = t('proxy.loadFailed')
    } finally {
        loading.value = false
    }
}

function openCreate(): void {
    dialogMode.value = 'create'
    editing.value = null
    formName.value = ''
    formUrl.value = ''
    dialogOpen.value = true
}

function openEdit(item: ProxyItem): void {
    dialogMode.value = 'edit'
    editing.value = item
    formName.value = item.name
    formUrl.value = item.url
    dialogOpen.value = true
}

function validateName(value: unknown): string {
    return typeof value === 'string' && value.trim() ? '' : t('proxy.nameRequired')
}

function validateUrl(value: unknown): string {
    const text = typeof value === 'string' ? value.trim() : ''
    if (!text) {
        return t('proxy.urlRequired')
    }
    if (!/^(https?|socks5?):\/\/.+/i.test(text)) {
        return t('proxy.protocolInvalid')
    }
    return ''
}

async function onSubmit(): Promise<void> {
    if (saving.value) {
        return
    }
    saving.value = true
    try {
        const payload = { name: formName.value.trim(), url: formUrl.value.trim() }
        if (dialogMode.value === 'edit' && editing.value) {
            await $fetch(`/api/proxy-configs/${editing.value.id}`, { method: 'PUT', body: payload })
        } else {
            await $fetch('/api/proxy-configs', { method: 'POST', body: payload })
        }
        toast.success(t('proxy.saved'))
        dialogOpen.value = false
        await load()
    } catch {
        toast.danger({ title: t('proxy.saveFailed') })
    } finally {
        saving.value = false
    }
}

async function onDelete(item: ProxyItem): Promise<void> {
    const confirmed = await confirmDialog.confirm({
        title: t('proxy.deleteTitle'),
        description: t('proxy.deleteDesc'),
        confirmLabel: t('actions.delete'),
        cancelLabel: t('actions.cancel'),
        tone: 'danger',
    })
    if (!confirmed) {
        return
    }
    try {
        await $fetch(`/api/proxy-configs/${item.id}`, { method: 'DELETE' })
        toast.success(t('proxy.deleteSuccess'))
        await load()
    } catch {
        toast.danger({ title: t('proxy.deleteFailed') })
    }
}

useHead(() => ({ title: `${t('proxy.title')} - ${t('app.title')}` }))
onMounted(load)
</script>

<template>
    <div class="page">
        <header class="page-heading">
            <div>
                <h1>{{ t('proxy.title') }}</h1>
                <p>{{ t('proxy.subtitle') }}</p>
            </div>
            <CaomeiButton variant="primary" @click="openCreate">
                <template #icon>
                    <Plus aria-hidden="true" />
                </template>
                {{ t('proxy.new') }}
            </CaomeiButton>
        </header>

        <CaomeiMessage
            v-if="loadError"
            tone="danger"
            role="alert"
            :title="t('proxy.loadFailed')"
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
                :data="items"
                :columns="columns"
                row-key="id"
                :loading="loading"
                :empty-text="t('proxy.empty')"
                :caption="t('proxy.title')"
                striped
            >
                <template #cell-name="{row}">
                    <span class="name-cell"><Globe :size="18" aria-hidden="true" />{{ row.name }}</span>
                </template>
                <template #cell-url="{row}">
                    <span class="muted">{{ row.url }}</span>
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
            <CaomeiEmpty v-else-if="items.length === 0" :title="t('proxy.empty')" />
            <article
                v-for="row in items"
                v-else
                :key="row.id"
                class="card"
            >
                <div class="card-head">
                    <strong class="name-cell"><Globe :size="18" aria-hidden="true" />{{ row.name }}</strong>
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
                    {{ row.url }}
                </p>
            </article>
        </div>

        <CaomeiDialog
            v-model:open="dialogOpen"
            :title="dialogMode === 'edit' ? t('proxy.formEdit') : t('proxy.formCreate')"
            size="sm"
        >
            <CaomeiForm
                novalidate
                class="form"
                @submit="onSubmit"
            >
                <CaomeiFormItem
                    :label="t('proxy.nameLabel')"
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
                            :placeholder="t('proxy.namePlaceholder')"
                            :invalid="field.invalid"
                            :aria-labelledby="field['aria-labelledby']"
                            :aria-describedby="field['aria-describedby']"
                            :aria-required="field['aria-required']"
                        />
                    </template>
                </CaomeiFormItem>
                <CaomeiFormItem
                    :label="t('proxy.urlLabel')"
                    name="url"
                    :hint="t('proxy.urlHint')"
                    :model-value="formUrl"
                    :validate="validateUrl"
                    required
                >
                    <template #default="field">
                        <CaomeiInput
                            :id="field.id"
                            v-model="formUrl"
                            :name="field.name"
                            type="url"
                            :placeholder="t('proxy.urlPlaceholder')"
                            :invalid="field.invalid"
                            :aria-labelledby="field['aria-labelledby']"
                            :aria-describedby="field['aria-describedby']"
                            :aria-required="field['aria-required']"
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
