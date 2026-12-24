<script setup lang="ts">
import { RefreshCw, Trash2 } from '@lucide/vue'
import { formatDataSize } from '@/lib/utils/bytes'

definePageMeta({ middleware: ['admin'] })

interface SystemInfo {
    runtime: {
        nodeVersion: string
        platform: string
        arch: string
        type: string
        release: string
        hostname: string
        cpuCount: number
        totalMemory: number
        freeMemory: number
        processUptimeSeconds: number
        osUptimeSeconds: number
    }
    database: {
        type: string
        sizeBytes: number | null
        sizeFormat: string | null
        tableCount: number | null
        indexCount: number | null
    }
}

interface ApiEnvelope<T> {
    code: number
    message: string
    data: T
}

interface DisableEmptyFeedsResult {
    totalEnabled: number
    disabledCount: number
    skippedCount: number
    disabledFeedIds: string[]
}

const { t } = useI18n()
const toast = useToast()
const confirmDialog = useConfirm()

const info = ref<SystemInfo | null>(null)
const loading = ref(false)
const loadError = ref('')
const acting = ref(false)

function extractErrorMessage(error: unknown, fallback: string): string {
    const message = (error as { data?: { message?: string } })?.data?.message
    return typeof message === 'string' && message ? message : fallback
}

function formatMemory(bytes: number | null | undefined): string {
    if (bytes === null || bytes === undefined) {
        return t('admin.system.unknown')
    }
    try {
        return formatDataSize(Math.trunc(bytes))
    } catch {
        return t('admin.system.unknown')
    }
}

function formatCount(value: number | null | undefined): string {
    return value === null || value === undefined ? t('admin.system.unknown') : String(value)
}

function formatUptime(seconds: number | undefined): string {
    return seconds === undefined ? t('admin.system.unknown') : t('admin.system.seconds', { count: seconds })
}

async function loadInfo(): Promise<void> {
    loading.value = true
    loadError.value = ''
    try {
        const res = await $fetch<ApiEnvelope<SystemInfo>>('/api/admin/system')
        info.value = res.data
    } catch {
        info.value = null
        loadError.value = t('admin.system.loadFailed')
    } finally {
        loading.value = false
    }
}

async function onVacuum(): Promise<void> {
    if (acting.value || !info.value) {
        return
    }
    if (info.value.database.type !== 'sqlite') {
        toast.danger({ title: t('admin.system.vacuumUnsupported') })
        return
    }
    const confirmed = await confirmDialog.confirm({
        title: t('admin.system.vacuumConfirmTitle'),
        description: t('admin.system.vacuumConfirmDesc'),
        confirmLabel: t('admin.system.vacuumButton'),
        cancelLabel: t('actions.cancel'),
        tone: 'danger',
    })
    if (!confirmed) {
        return
    }
    acting.value = true
    try {
        await $fetch('/api/admin/system/sqlite-vacuum', { method: 'POST' })
        toast.success(t('admin.system.vacuumSuccess'))
        await loadInfo()
    } catch (error: unknown) {
        toast.danger({ title: t('admin.system.vacuumFailed'), description: extractErrorMessage(error, t('admin.system.vacuumFailed')) })
    } finally {
        acting.value = false
    }
}

async function onDisableEmptyFeeds(): Promise<void> {
    if (acting.value) {
        return
    }
    const confirmed = await confirmDialog.confirm({
        title: t('admin.system.emptyFeedsConfirmTitle'),
        description: t('admin.system.emptyFeedsConfirmDesc'),
        confirmLabel: t('admin.system.emptyFeedsButton'),
        cancelLabel: t('actions.cancel'),
        tone: 'danger',
    })
    if (!confirmed) {
        return
    }
    acting.value = true
    try {
        const res = await $fetch<ApiEnvelope<DisableEmptyFeedsResult>>('/api/admin/system/disable-empty-feeds', { method: 'POST' })
        toast.success(t('admin.system.emptyFeedsSuccess', { count: res.data.disabledCount }))
        await loadInfo()
    } catch (error: unknown) {
        toast.danger({ title: t('admin.system.emptyFeedsFailed'), description: extractErrorMessage(error, t('admin.system.emptyFeedsFailed')) })
    } finally {
        acting.value = false
    }
}

useHead(() => ({ title: `${t('admin.system.title')} - ${t('app.title')}` }))

onMounted(() => {
    void loadInfo()
})
</script>

<template>
    <div class="page">
        <header class="page-heading">
            <div>
                <h1>{{ t('admin.system.title') }}</h1>
                <p>{{ t('admin.system.subtitle') }}</p>
            </div>
            <CaomeiButton
                variant="ghost"
                :loading="loading"
                @click="loadInfo"
            >
                <template #icon>
                    <RefreshCw aria-hidden="true" />
                </template>
                {{ t('admin.system.refresh') }}
            </CaomeiButton>
        </header>

        <CaomeiMessage
            v-if="loadError"
            tone="danger"
            role="alert"
            :title="t('admin.system.loadFailed')"
            :description="loadError"
        >
            <template #actions>
                <CaomeiButton
                    variant="secondary"
                    size="sm"
                    @click="loadInfo"
                >
                    {{ t('actions.retry') }}
                </CaomeiButton>
            </template>
        </CaomeiMessage>

        <template v-if="info">
            <CaomeiCard as="section" :title="t('admin.system.runtimeTitle')">
                <CaomeiDescriptions :columns="2" bordered>
                    <CaomeiDescriptionsItem :label="t('admin.system.nodeVersion')">
                        {{ info.runtime.nodeVersion }}
                    </CaomeiDescriptionsItem>
                    <CaomeiDescriptionsItem :label="t('admin.system.platform')">
                        {{ info.runtime.platform }}
                    </CaomeiDescriptionsItem>
                    <CaomeiDescriptionsItem :label="t('admin.system.arch')">
                        {{ info.runtime.arch }}
                    </CaomeiDescriptionsItem>
                    <CaomeiDescriptionsItem :label="t('admin.system.osType')">
                        {{ info.runtime.type }}
                    </CaomeiDescriptionsItem>
                    <CaomeiDescriptionsItem :label="t('admin.system.osRelease')">
                        {{ info.runtime.release }}
                    </CaomeiDescriptionsItem>
                    <CaomeiDescriptionsItem :label="t('admin.system.hostname')">
                        {{ info.runtime.hostname }}
                    </CaomeiDescriptionsItem>
                    <CaomeiDescriptionsItem :label="t('admin.system.cpuCount')">
                        {{ info.runtime.cpuCount }}
                    </CaomeiDescriptionsItem>
                    <CaomeiDescriptionsItem :label="t('admin.system.totalMemory')">
                        {{ formatMemory(info.runtime.totalMemory) }}
                    </CaomeiDescriptionsItem>
                    <CaomeiDescriptionsItem :label="t('admin.system.freeMemory')">
                        {{ formatMemory(info.runtime.freeMemory) }}
                    </CaomeiDescriptionsItem>
                    <CaomeiDescriptionsItem :label="t('admin.system.processUptime')">
                        {{ formatUptime(info.runtime.processUptimeSeconds) }}
                    </CaomeiDescriptionsItem>
                    <CaomeiDescriptionsItem :label="t('admin.system.osUptime')">
                        {{ formatUptime(info.runtime.osUptimeSeconds) }}
                    </CaomeiDescriptionsItem>
                </CaomeiDescriptions>
            </CaomeiCard>

            <CaomeiCard as="section" :title="t('admin.system.databaseTitle')">
                <CaomeiDescriptions :columns="2" bordered>
                    <CaomeiDescriptionsItem :label="t('admin.system.dbType')">
                        {{ info.database.type }}
                    </CaomeiDescriptionsItem>
                    <CaomeiDescriptionsItem :label="t('admin.system.dbSize')">
                        {{ info.database.sizeFormat ?? formatMemory(info.database.sizeBytes) }}
                    </CaomeiDescriptionsItem>
                    <CaomeiDescriptionsItem :label="t('admin.system.tableCount')">
                        {{ formatCount(info.database.tableCount) }}
                    </CaomeiDescriptionsItem>
                    <CaomeiDescriptionsItem :label="t('admin.system.indexCount')">
                        {{ formatCount(info.database.indexCount) }}
                    </CaomeiDescriptionsItem>
                </CaomeiDescriptions>
            </CaomeiCard>

            <div class="actions-grid">
                <CaomeiCard as="section" :title="t('admin.system.vacuumTitle')">
                    <p class="desc">
                        {{ t('admin.system.vacuumDesc') }}
                    </p>
                    <p v-if="info.database.type !== 'sqlite'" class="warn">
                        {{ t('admin.system.vacuumUnsupported') }}
                    </p>
                    <CaomeiButton
                        variant="secondary"
                        :disabled="acting || info.database.type !== 'sqlite'"
                        :loading="acting"
                        @click="onVacuum"
                    >
                        {{ t('admin.system.vacuumButton') }}
                    </CaomeiButton>
                </CaomeiCard>

                <CaomeiCard as="section" :title="t('admin.system.emptyFeedsTitle')">
                    <p class="desc">
                        {{ t('admin.system.emptyFeedsDesc') }}
                    </p>
                    <CaomeiButton
                        variant="secondary"
                        tone="danger"
                        :disabled="acting"
                        :loading="acting"
                        @click="onDisableEmptyFeeds"
                    >
                        <template #icon>
                            <Trash2 aria-hidden="true" />
                        </template>
                        {{ t('admin.system.emptyFeedsButton') }}
                    </CaomeiButton>
                </CaomeiCard>
            </div>
        </template>
    </div>
</template>

<style scoped>
.page {
    display: flex;
    flex-direction: column;
    gap: 1rem;
    max-width: 1100px;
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

.actions-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
    gap: 1rem;
}

.desc {
    margin: 0 0 0.75rem;
    color: var(--caomei-color-text-muted);
}

.warn {
    margin: 0 0 0.75rem;
    color: var(--caomei-color-warning, #b45309);
}
</style>
