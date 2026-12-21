<script setup lang="ts">
import { Upload } from '@lucide/vue'

const open = defineModel<boolean>('open', { default: false })
const emit = defineEmits<{ imported: [] }>()
const { t } = useI18n()
const toast = useToast()

const files = ref<File[]>([])
const importing = ref(false)
const errorMessage = ref('')
const summary = ref<{ imported: number, skipped: number, failed: number } | null>(null)

watch(open, (value) => {
    if (value) {
        files.value = []
        errorMessage.value = ''
        summary.value = null
    }
})

async function onImport(): Promise<void> {
    const file = files.value[0]
    if (!file) {
        errorMessage.value = t('opml.noFile')
        return
    }
    if (file.size > 10 * 1024 * 1024) {
        errorMessage.value = t('opml.sizeExceeded')
        return
    }
    importing.value = true
    errorMessage.value = ''
    summary.value = null
    try {
        const content = await file.text()
        const res = await $fetch<{ data: { imported: number, skipped: number, failed: number } }>('/api/feeds/import', {
            method: 'POST',
            body: { content },
        })
        summary.value = res.data
        toast.success(t('opml.summary', res.data))
        emit('imported')
    } catch (error: unknown) {
        const message = (error as { data?: { message?: string } })?.data?.message
        errorMessage.value = typeof message === 'string' && message ? message : t('opml.failed')
    } finally {
        importing.value = false
    }
}
</script>

<template>
    <CaomeiDialog
        v-model:open="open"
        :title="t('opml.title')"
        :description="t('opml.desc')"
    >
        <div class="opml-body">
            <CaomeiFileUpload
                v-model="files"
                mode="basic"
                accept=".xml,.opml,text/xml,application/xml"
                :max-file-size="10 * 1024 * 1024"
                :choose-label="t('opml.choose')"
            />
            <CaomeiMessage
                v-if="errorMessage"
                tone="danger"
                role="alert"
                :title="t('opml.failed')"
                :description="errorMessage"
            />
            <CaomeiMessage
                v-if="summary"
                tone="success"
                :title="t('opml.title')"
                :description="t('opml.summary', summary)"
            />
        </div>
        <template #footer>
            <CaomeiButton variant="secondary" @click="open = false">
                {{ t('actions.close') }}
            </CaomeiButton>
            <CaomeiButton
                variant="primary"
                :loading="importing"
                :disabled="importing"
                @click="onImport"
            >
                <template #icon>
                    <Upload aria-hidden="true" />
                </template>
                {{ importing ? t('opml.importing') : t('opml.import') }}
            </CaomeiButton>
        </template>
    </CaomeiDialog>
</template>

<style scoped>
.opml-body {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
}
</style>
