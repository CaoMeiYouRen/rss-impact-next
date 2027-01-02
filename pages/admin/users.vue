<script setup lang="ts">
import { Pencil, Plus, RefreshCw, Trash2, Users } from '@lucide/vue'
import type { DataTableColumn } from 'caomei-ui'
import { useAuth } from '~/composables/use-auth'

definePageMeta({ middleware: ['admin'] })

interface AdminUserItem {
    id: string
    email: string
    name: string | null
    role: 'admin' | 'user'
    emailVerified: boolean
    image: string | null
    createdAt: string
    updatedAt: string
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

const { t, locale } = useI18n()
const toast = useToast()
const confirmDialog = useConfirm()
const { user: currentUser } = useAuth()

const items = ref<AdminUserItem[]>([])
const total = ref(0)
const page = ref(1)
const limit = ref(20)
const loading = ref(false)
const loadError = ref('')
const keyword = ref('')
const filterRole = ref('')

const drawerOpen = ref(false)
const drawerMode = ref<'create' | 'edit'>('create')
const editingUser = ref<AdminUserItem | null>(null)
const formEmail = ref('')
const formName = ref('')
const formRole = ref<'admin' | 'user'>('user')
const formPassword = ref('')
const formError = ref('')
const saving = ref(false)

const roleFilterOptions = computed(() => [
    { value: '', label: t('admin.users.allRoles') },
    { value: 'admin', label: t('admin.users.roleAdmin') },
    { value: 'user', label: t('admin.users.roleUser') },
])
const roleFormOptions = computed(() => [
    { value: 'user', label: t('admin.users.roleUser') },
    { value: 'admin', label: t('admin.users.roleAdmin') },
])
const columns = computed<DataTableColumn<AdminUserItem>[]>(() => [
    { key: 'email', header: t('admin.users.columnEmail') },
    { key: 'name', header: t('admin.users.columnName') },
    { key: 'role', header: t('admin.users.columnRole'), width: '110px' },
    { key: 'emailVerified', header: t('admin.users.columnVerified'), width: '120px' },
    { key: 'createdAt', header: t('admin.users.columnCreated') },
    { key: 'actions', header: '', width: '110px', align: 'right' },
])

function formatDate(value?: string | null): string {
    if (!value) {
        return '—'
    }
    const date = new Date(value)
    return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString(locale.value)
}

function roleLabel(role: string): string {
    return role === 'admin' ? t('admin.users.roleAdmin') : t('admin.users.roleUser')
}

function extractErrorMessage(error: unknown, fallback: string): string {
    const message = (error as { data?: { message?: string } })?.data?.message
    return typeof message === 'string' && message ? message : fallback
}

async function loadUsers(): Promise<void> {
    loading.value = true
    loadError.value = ''
    try {
        const query: Record<string, string | number> = { page: page.value, limit: limit.value }
        if (filterRole.value) {
            query.role = filterRole.value
        }
        if (keyword.value.trim()) {
            query.keyword = keyword.value.trim()
        }
        const res = await $fetch<ApiEnvelope<Paginated<AdminUserItem>>>('/api/admin/users', { query })
        items.value = res.data.items
        total.value = res.data.total
    } catch {
        loadError.value = t('admin.users.loadFailed')
    } finally {
        loading.value = false
    }
}

function applyFilters(): void {
    page.value = 1
    void loadUsers()
}

function onPageChange(next: number): void {
    page.value = next
    void loadUsers()
}

function openCreate(): void {
    drawerMode.value = 'create'
    editingUser.value = null
    formEmail.value = ''
    formName.value = ''
    formRole.value = 'user'
    formPassword.value = ''
    formError.value = ''
    drawerOpen.value = true
}

function openEdit(row: AdminUserItem): void {
    drawerMode.value = 'edit'
    editingUser.value = row
    formEmail.value = row.email
    formName.value = row.name ?? ''
    formRole.value = row.role
    formPassword.value = ''
    formError.value = ''
    drawerOpen.value = true
}

function validateForm(): string {
    const email = formEmail.value.trim()
    if (!email) {
        return t('admin.users.emailRequired')
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(email)) {
        return t('admin.users.emailInvalid')
    }
    if (!formName.value.trim()) {
        return t('admin.users.nameRequired')
    }
    if (drawerMode.value === 'create' && !formPassword.value) {
        return t('admin.users.passwordRequired')
    }
    if (formPassword.value && formPassword.value.length < 8) {
        return t('admin.users.passwordTooShort')
    }
    return ''
}

async function onSubmit(): Promise<void> {
    if (saving.value) {
        return
    }
    const validation = validateForm()
    if (validation) {
        formError.value = validation
        return
    }
    formError.value = ''
    saving.value = true
    try {
        if (drawerMode.value === 'edit' && editingUser.value) {
            const payload: Record<string, unknown> = {
                name: formName.value.trim(),
                role: formRole.value,
            }
            if (formPassword.value) {
                payload.password = formPassword.value
            }
            await $fetch(`/api/admin/users/${editingUser.value.id}`, { method: 'PUT', body: payload })
        } else {
            await $fetch('/api/admin/users', {
                method: 'POST',
                body: {
                    email: formEmail.value.trim(),
                    name: formName.value.trim(),
                    role: formRole.value,
                    password: formPassword.value,
                },
            })
        }
        toast.success(t('admin.users.saved'))
        drawerOpen.value = false
        await loadUsers()
    } catch (error: unknown) {
        const message = extractErrorMessage(error, t('admin.users.saveFailed'))
        formError.value = message
        toast.danger({ title: t('admin.users.saveFailed'), description: message })
    } finally {
        saving.value = false
    }
}

async function onDelete(row: AdminUserItem): Promise<void> {
    if (row.id === currentUser.value?.id) {
        toast.danger({ title: t('admin.users.deleteSelf') })
        return
    }
    const confirmed = await confirmDialog.confirm({
        title: t('admin.users.deleteTitle'),
        description: t('admin.users.deleteDesc'),
        confirmLabel: t('actions.delete'),
        cancelLabel: t('actions.cancel'),
        tone: 'danger',
    })
    if (!confirmed) {
        return
    }
    try {
        await $fetch(`/api/admin/users/${row.id}`, { method: 'DELETE' })
        toast.success(t('admin.users.deleteSuccess'))
        if (items.value.length === 1 && page.value > 1) {
            page.value -= 1
        }
        await loadUsers()
    } catch (error: unknown) {
        toast.danger({ title: t('admin.users.deleteFailed'), description: extractErrorMessage(error, t('admin.users.deleteFailed')) })
    }
}

useHead(() => ({ title: `${t('admin.users.title')} - ${t('app.title')}` }))

onMounted(() => {
    void loadUsers()
})
</script>

<template>
    <div class="page">
        <header class="page-heading">
            <div>
                <h1>{{ t('admin.users.title') }}</h1>
                <p>{{ t('admin.users.subtitle') }}</p>
            </div>
            <CaomeiButton variant="primary" @click="openCreate">
                <template #icon>
                    <Plus aria-hidden="true" />
                </template>
                {{ t('admin.users.new') }}
            </CaomeiButton>
        </header>

        <div class="toolbar">
            <CaomeiSelect
                v-model="filterRole"
                :options="roleFilterOptions"
                option-label="label"
                option-value="value"
                allow-empty-value
                :label="t('admin.users.filterRole')"
                :aria-label="t('admin.users.filterRole')"
                class="filter-select"
                @update:model-value="applyFilters"
            />
            <CaomeiInput
                v-model="keyword"
                name="adminUserKeyword"
                :placeholder="t('admin.users.searchPlaceholder')"
                :aria-label="t('admin.users.searchPlaceholder')"
                class="keyword-input"
                @enter="applyFilters"
            />
            <CaomeiButton variant="secondary" @click="applyFilters">
                {{ t('admin.users.search') }}
            </CaomeiButton>
            <CaomeiButton
                variant="ghost"
                :loading="loading"
                @click="loadUsers"
            >
                <template #icon>
                    <RefreshCw aria-hidden="true" />
                </template>
                {{ t('admin.users.refresh') }}
            </CaomeiButton>
        </div>

        <CaomeiMessage
            v-if="loadError"
            tone="danger"
            role="alert"
            :title="t('admin.users.loadFailed')"
            :description="loadError"
        >
            <template #actions>
                <CaomeiButton
                    variant="secondary"
                    size="sm"
                    @click="loadUsers"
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
                :caption="t('admin.users.title')"
                :empty-text="t('admin.users.empty')"
                @update:page="onPageChange"
            >
                <template #cell-email="{row}">
                    <span class="email-cell"><Users :size="18" aria-hidden="true" />{{ row.email }}</span>
                </template>
                <template #cell-name="{row}">
                    {{ row.name || '—' }}
                </template>
                <template #cell-role="{row}">
                    <CaomeiTag :tone="row.role === 'admin' ? 'primary' : 'neutral'" size="sm">
                        {{ roleLabel(row.role) }}
                    </CaomeiTag>
                </template>
                <template #cell-emailVerified="{row}">
                    <span class="muted">{{ row.emailVerified ? t('admin.users.verifiedYes') : t('admin.users.verifiedNo') }}</span>
                </template>
                <template #cell-createdAt="{row}">
                    <span class="muted">{{ formatDate(row.createdAt) }}</span>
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
                            :tooltip="row.id === currentUser?.id ? t('admin.users.deleteSelf') : t('actions.delete')"
                            :disabled="row.id === currentUser?.id"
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

        <div v-if="!loadError" class="mobile-cards">
            <CaomeiSkeleton
                v-if="loading"
                variant="rectangular"
                :height="100"
            />
            <CaomeiEmpty v-else-if="items.length === 0" :title="t('admin.users.empty')" />
            <template v-else>
                <article
                    v-for="row in items"
                    :key="row.id"
                    class="card"
                >
                    <div class="card-head">
                        <strong class="email-cell">{{ row.email }}</strong>
                        <CaomeiTag :tone="row.role === 'admin' ? 'primary' : 'neutral'" size="sm">
                            {{ roleLabel(row.role) }}
                        </CaomeiTag>
                    </div>
                    <p class="muted">
                        {{ row.name || '—' }} · {{ row.emailVerified ? t('admin.users.verifiedYes') : t('admin.users.verifiedNo') }}
                    </p>
                    <p class="muted">
                        {{ formatDate(row.createdAt) }}
                    </p>
                    <div class="card-actions">
                        <CaomeiButton
                            variant="secondary"
                            size="sm"
                            @click="openEdit(row)"
                        >
                            {{ t('actions.edit') }}
                        </CaomeiButton>
                        <CaomeiButton
                            variant="ghost"
                            tone="danger"
                            size="sm"
                            :disabled="row.id === currentUser?.id"
                            @click="onDelete(row)"
                        >
                            {{ t('actions.delete') }}
                        </CaomeiButton>
                    </div>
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

        <CaomeiDrawer
            v-model:open="drawerOpen"
            position="right"
            size="md"
            :title="drawerMode === 'edit' ? t('admin.users.formEdit') : t('admin.users.formCreate')"
        >
            <CaomeiForm
                novalidate
                class="user-form"
                @submit="onSubmit"
            >
                <CaomeiMessage
                    v-if="formError"
                    tone="danger"
                    role="alert"
                    :description="formError"
                />
                <CaomeiFormItem
                    :label="t('admin.users.emailLabel')"
                    name="email"
                    required
                >
                    <template #default="field">
                        <CaomeiInput
                            :id="field.id"
                            v-model="formEmail"
                            name="email"
                            type="email"
                            :disabled="drawerMode === 'edit'"
                            :placeholder="t('admin.users.emailPlaceholder')"
                            :aria-labelledby="field['aria-labelledby']"
                            :aria-required="field['aria-required']"
                        />
                    </template>
                </CaomeiFormItem>
                <CaomeiFormItem
                    :label="t('admin.users.nameLabel')"
                    name="name"
                    required
                >
                    <template #default="field">
                        <CaomeiInput
                            :id="field.id"
                            v-model="formName"
                            name="name"
                            :placeholder="t('admin.users.namePlaceholder')"
                            :aria-labelledby="field['aria-labelledby']"
                            :aria-required="field['aria-required']"
                        />
                    </template>
                </CaomeiFormItem>
                <!-- 业务性宽度覆盖：角色 Select 在窄抽屉内铺满列宽；caomei-ui 1.9.1/1.9.2 未变更 --caomei-select-max-width 契约，保留（非上游缺陷 workaround） -->
                <CaomeiFormItem :label="t('admin.users.roleLabel')" name="role">
                    <template #default="field">
                        <CaomeiSelect
                            :id="field.id"
                            v-model="formRole"
                            name="role"
                            :options="roleFormOptions"
                            option-label="label"
                            option-value="value"
                            :aria-labelledby="field['aria-labelledby']"
                            style="--caomei-select-max-width: none"
                        />
                    </template>
                </CaomeiFormItem>
                <CaomeiFormItem
                    :label="t('admin.users.passwordLabel')"
                    name="password"
                    :required="drawerMode === 'create'"
                >
                    <template #default="field">
                        <CaomeiPassword
                            :id="field.id"
                            v-model="formPassword"
                            name="password"
                            autocomplete="new-password"
                            :placeholder="t('admin.users.passwordPlaceholder')"
                            :feedback="false"
                            :aria-labelledby="field['aria-labelledby']"
                            :aria-required="drawerMode === 'create' ? field['aria-required'] : undefined"
                        />
                        <p v-if="drawerMode === 'edit'" class="hint">
                            {{ t('admin.users.passwordEditHint') }}
                        </p>
                    </template>
                </CaomeiFormItem>
                <div class="form-actions">
                    <CaomeiButton
                        type="button"
                        variant="secondary"
                        @click="drawerOpen = false"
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
    align-items: center;
    gap: 0.5rem;
}

.filter-select {
    --caomei-select-max-width: 14rem;
}

.keyword-input {
    max-width: 18rem;
}

.email-cell {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    word-break: break-all;
}

.muted {
    color: var(--caomei-color-text-muted);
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
    align-items: flex-start;
    justify-content: space-between;
    gap: 0.75rem;
}

.card p {
    margin: 0;
}

.card-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
}

.card-pagination {
    display: flex;
    justify-content: center;
}

.user-form {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
}

.hint {
    margin: 0.25rem 0 0;
    color: var(--caomei-color-text-muted);
    font-size: var(--caomei-font-size-sm);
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
