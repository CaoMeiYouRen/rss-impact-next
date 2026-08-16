<script setup lang="ts">
import { useToast } from 'primevue/usetoast'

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
    timestamp: string
}

const toast = useToast()

const categories = ref<CategoryItem[]>([])
const loading = ref(false)
const dialogVisible = ref(false)
const dialogMode = ref<'create' | 'edit'>('create')
const saving = ref(false)
const editingCategory = ref<CategoryItem | null>(null)
const form = ref({ name: '', description: '' })

async function loadCategories() {
    loading.value = true
    try {
        const res = await $fetch<ApiEnvelope<CategoryItem[]>>('/api/categories')
        categories.value = res.data
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : '加载失败'
        toast.add({ severity: 'error', summary: '加载失败', detail: message, life: 3000 })
    } finally {
        loading.value = false
    }
}

function openCreate() {
    dialogMode.value = 'create'
    editingCategory.value = null
    form.value = { name: '', description: '' }
    dialogVisible.value = true
}

function openEdit(category: CategoryItem) {
    dialogMode.value = 'edit'
    editingCategory.value = category
    form.value = { name: category.name, description: category.description ?? '' }
    dialogVisible.value = true
}

async function saveCategory() {
    if (!form.value.name.trim()) {
        toast.add({ severity: 'warn', summary: '提示', detail: '请填写分类名称', life: 3000 })
        return
    }
    saving.value = true
    try {
        if (dialogMode.value === 'create') {
            await $fetch('/api/categories', { method: 'POST', body: form.value })
            toast.add({ severity: 'success', summary: '创建成功', life: 3000 })
        } else if (editingCategory.value) {
            await $fetch(`/api/categories/${editingCategory.value.id}`, { method: 'PUT', body: form.value })
            toast.add({ severity: 'success', summary: '更新成功', life: 3000 })
        }
        dialogVisible.value = false
        await loadCategories()
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : '保存失败'
        toast.add({ severity: 'error', summary: '保存失败', detail: message, life: 3000 })
    } finally {
        saving.value = false
    }
}

async function deleteCategory(category: CategoryItem) {
    try {
        await $fetch(`/api/categories/${category.id}`, { method: 'DELETE' })
        toast.add({ severity: 'success', summary: '删除成功', life: 3000 })
        await loadCategories()
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : '删除失败'
        toast.add({ severity: 'error', summary: '删除失败', detail: message, life: 3000 })
    }
}

onMounted(loadCategories)
</script>

<template>
    <div class="categories-page">
        <div class="page-header">
            <h2>分类管理</h2>
            <Button
                label="新建分类"
                icon="pi pi-plus"
                @click="openCreate"
            />
        </div>

        <Card>
            <template #content>
                <DataTable
                    :value="categories"
                    :loading="loading"
                    striped-rows
                    size="small"
                >
                    <Column field="name" header="名称">
                        <template #body="{data}">
                            <div class="category-name">
                                <i class="pi pi-folder" />
                                <span>{{ data.name }}</span>
                            </div>
                        </template>
                    </Column>
                    <Column field="description" header="描述">
                        <template #body="{data}">
                            <span class="muted">{{ data.description || '—' }}</span>
                        </template>
                    </Column>
                    <Column header="操作" style="width: 120px">
                        <template #body="{data}">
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
                                @click="deleteCategory(data)"
                            />
                        </template>
                    </Column>
                </DataTable>
            </template>
        </Card>

        <Dialog
            v-model:visible="dialogVisible"
            :header="dialogMode === 'create' ? '新建分类' : '编辑分类'"
            modal
            :style="{width: '420px'}"
        >
            <div class="form-grid">
                <div class="field">
                    <label>名称 *</label>
                    <InputText v-model="form.name" class="w-full" />
                </div>
                <div class="field">
                    <label>描述</label>
                    <Textarea
                        v-model="form.description"
                        rows="3"
                        class="w-full"
                    />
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
                    @click="saveCategory"
                />
            </template>
        </Dialog>
    </div>
</template>

<style scoped>
.categories-page {
    max-width: 900px;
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

.category-name {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    font-weight: 500;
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

.w-full {
    width: 100%;
}
</style>
