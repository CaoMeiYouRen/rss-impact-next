<script setup lang="ts">
interface HookOptions {
    hookTypes: string[]
    pushTypes: { value: string, label: string }[]
    webhookMethods: string[]
    aiActions: string[]
    aiContentTypes: string[]
    aiResponseFormats: string[]
    bitTorrentTypes: string[]
}

interface HookItem {
    id: string
    name: string
    type: string
    config?: Record<string, unknown>
    filter?: Record<string, string | number | undefined>
    filterout?: Record<string, string | number | undefined>
    isReversed: boolean
    proxyConfigId?: string | null
    feeds?: { id: string }[]
}

const props = defineProps<{
    mode: 'create' | 'edit'
    hook: HookItem | null
    options: HookOptions
    feeds: { id: string, title: string }[]
    proxies: { id: string, name: string }[]
}>()
const open = defineModel<boolean>('open', { default: false })
const emit = defineEmits<{ saved: [] }>()

const { t } = useI18n()
const toast = useToast()
const saving = ref(false)

const name = ref('')
const type = ref('webhook')
const isReversed = ref(false)
const selectedFeedIds = ref<(string | number)[]>([])
const proxyConfigId = ref('')
const filter = ref<Record<string, string | number | undefined>>({})
const filterout = ref<Record<string, string | number | undefined>>({})
const baseConfig = ref<Record<string, unknown>>({})

const notifType = ref('Telegram')
const notifConfigJson = ref('{}')
const notifOptionJson = ref('{}')
const notifRemoteUrl = ref('')
const notifRemoteKey = ref('')
const isMergePush = ref(false)
const isMarkdown = ref(false)
const isSnippet = ref(false)
const onlySummary = ref(false)
const useAiSummary = ref(false)
const appendAiSummary = ref(false)
const maxLength = ref('4096')
const isRemotePush = ref(false)

const webhookUrl = ref('')
const webhookMethod = ref('POST')
const webhookTimeout = ref('60')
const webhookQueryJson = ref('')
const webhookDataJson = ref('')
const webhookHeadersJson = ref('')

const aiAction = ref('summary')
const aiApiKey = ref('')
const aiModel = ref('gpt-3.5-turbo')
const aiEndpoint = ref('https://api.openai.com/v1')
const aiPrompt = ref('')
const aiTimeout = ref('120')
const aiTemperature = ref('0')
const aiMaxContext = ref('4096')
const aiMaxTokens = ref('2048')
const aiMinContentLength = ref('1024')
const aiContentType = ref('text')
const aiOnlySummaryEmpty = ref(false)
const aiIsSplit = ref(true)
const aiIsIncludeTitle = ref(true)

const btBaseUrl = ref('')
const btUsername = ref('')
const btPassword = ref('')
const btDownloadPath = ref('')
const btMaxSize = ref('')
const btMinDiskSize = ref('')
const btAutoRemove = ref(false)

const downloadSuffixes = ref('\\.(jpe?g|png|gif)$')
const downloadSkipHashes = ref('')
const downloadTimeout = ref('60')

const regularContentRegular = ref('')
const regularContentReplace = ref('')

const typeOptions = computed(() => props.options.hookTypes.map((value) => ({ value, label: t(`hooks.types.${value}`) })))
const pushOptions = computed(() => props.options.pushTypes.map((item) => ({ value: item.value, label: item.label || item.value })))
const methodOptions = computed(() => props.options.webhookMethods.map((value) => ({ value, label: value })))
const feedOptions = computed(() => props.feeds.map((feed) => ({ value: feed.id, label: feed.title })))
const proxyOptions = computed(() => [
    { value: '', label: t('hooks.noProxy') },
    ...props.proxies.map((proxy) => ({ value: proxy.id, label: proxy.name })),
])
const aiActionOptions = computed(() => [
    { value: 'summary', label: t('hooks.aiActionSummary') },
    { value: 'generateCategory', label: t('hooks.aiActionCategory') },
])
const contentTypeOptions = computed(() => [
    { value: 'text', label: t('hooks.aiContentText') },
    { value: 'html', label: t('hooks.aiContentHtml') },
])
const btTypeOptions = computed(() => props.options.bitTorrentTypes.map((value) => ({ value, label: value })))

function parseJsonField(text: string, field: string, optional = false): unknown {
    const trimmed = text.trim()
    if (!trimmed) {
        if (optional) {
            return undefined
        }
        throw new Error(t('hooks.jsonInvalid', { field }))
    }
    try {
        return JSON.parse(trimmed) as unknown
    } catch {
        throw new Error(t('hooks.jsonInvalid', { field }))
    }
}

function objectOrEmpty(value: unknown): Record<string, unknown> {
    return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
}

function stringify(value: unknown, fallback = '{}'): string {
    try {
        return value === undefined ? fallback : JSON.stringify(value, null, 2)
    } catch {
        return fallback
    }
}

function resetDefaults(): void {
    baseConfig.value = {}
    filter.value = {}
    filterout.value = {}
    isReversed.value = false
    selectedFeedIds.value = []
    proxyConfigId.value = ''
    notifType.value = 'Telegram'
    notifConfigJson.value = '{}'
    notifOptionJson.value = '{}'
    notifRemoteUrl.value = ''
    notifRemoteKey.value = ''
    isMergePush.value = false
    isMarkdown.value = false
    isSnippet.value = false
    onlySummary.value = false
    useAiSummary.value = false
    appendAiSummary.value = false
    maxLength.value = '4096'
    isRemotePush.value = false
    webhookUrl.value = ''
    webhookMethod.value = 'POST'
    webhookTimeout.value = '60'
    webhookQueryJson.value = ''
    webhookDataJson.value = ''
    webhookHeadersJson.value = ''
    aiAction.value = 'summary'
    aiApiKey.value = ''
    aiModel.value = 'gpt-3.5-turbo'
    aiEndpoint.value = 'https://api.openai.com/v1'
    aiPrompt.value = ''
    aiTimeout.value = '120'
    aiTemperature.value = '0'
    aiMaxContext.value = '4096'
    aiMaxTokens.value = '2048'
    aiMinContentLength.value = '1024'
    aiContentType.value = 'text'
    aiOnlySummaryEmpty.value = false
    aiIsSplit.value = true
    aiIsIncludeTitle.value = true
    btBaseUrl.value = ''
    btUsername.value = ''
    btPassword.value = ''
    btDownloadPath.value = ''
    btMaxSize.value = ''
    btMinDiskSize.value = ''
    btAutoRemove.value = false
    downloadSuffixes.value = '\\.(jpe?g|png|gif)$'
    downloadSkipHashes.value = ''
    downloadTimeout.value = '60'
    regularContentRegular.value = ''
    regularContentReplace.value = ''
}

function loadFromHook(hook: HookItem): void {
    name.value = hook.name
    type.value = hook.type
    isReversed.value = hook.isReversed
    selectedFeedIds.value = (hook.feeds ?? []).map((feed) => feed.id)
    proxyConfigId.value = hook.proxyConfigId ?? ''
    filter.value = { ...(hook.filter ?? {}) }
    filterout.value = { ...(hook.filterout ?? {}) }
    baseConfig.value = { ...(hook.config ?? {}) }
    const config = objectOrEmpty(hook.config)
    if (hook.type === 'notification') {
        notifType.value = typeof config.type === 'string' ? config.type : 'Telegram'
        notifConfigJson.value = stringify(config.config ?? {}, '{}')
        notifOptionJson.value = stringify(config.option ?? {}, '{}')
        notifRemoteUrl.value = typeof config.remotePushUrl === 'string' ? config.remotePushUrl : ''
        notifRemoteKey.value = typeof config.remoteForwardKey === 'string' ? config.remoteForwardKey : ''
        isMergePush.value = Boolean(config.isMergePush)
        isMarkdown.value = Boolean(config.isMarkdown)
        isSnippet.value = Boolean(config.isSnippet)
        onlySummary.value = Boolean(config.onlySummary)
        useAiSummary.value = Boolean(config.useAiSummary)
        appendAiSummary.value = Boolean(config.appendAiSummary)
        maxLength.value = String(Number(config.maxLength ?? 4096) || 4096)
        isRemotePush.value = Boolean(config.isRemotePush)
    } else if (hook.type === 'webhook') {
        webhookUrl.value = typeof config.url === 'string' ? config.url : ''
        webhookMethod.value = typeof config.method === 'string' ? config.method : 'POST'
        webhookTimeout.value = String(Number(config.timeout ?? 60) || 60)
        webhookQueryJson.value = config.query ? stringify(config.query, '') : ''
        webhookDataJson.value = config.data ? stringify(config.data, '') : ''
        webhookHeadersJson.value = config.headers ? stringify(config.headers, '') : ''
    } else if (hook.type === 'aiSummary') {
        aiAction.value = typeof config.action === 'string' ? config.action : 'summary'
        aiApiKey.value = typeof config.apiKey === 'string' ? config.apiKey : ''
        aiModel.value = typeof config.model === 'string' ? config.model : 'gpt-3.5-turbo'
        aiEndpoint.value = typeof config.endpoint === 'string' ? config.endpoint : 'https://api.openai.com/v1'
        aiPrompt.value = typeof config.prompt === 'string' ? config.prompt : ''
        aiTimeout.value = String(Number(config.timeout ?? 120) || 120)
        aiTemperature.value = String(Number(config.temperature ?? 0))
        aiMaxContext.value = String(Number(config.maxContextLength ?? 4096) || 4096)
        aiMaxTokens.value = String(Number(config.maxTokens ?? 2048) || 2048)
        aiMinContentLength.value = String(Number(config.minContentLength ?? 1024))
        aiContentType.value = typeof config.contentType === 'string' ? config.contentType : 'text'
        aiOnlySummaryEmpty.value = Boolean(config.isOnlySummaryEmpty)
        aiIsSplit.value = config.isSplit !== false
        aiIsIncludeTitle.value = config.isIncludeTitle !== false
    } else if (hook.type === 'bitTorrent') {
        btBaseUrl.value = typeof config.baseUrl === 'string' ? config.baseUrl : ''
        btUsername.value = typeof config.username === 'string' ? config.username : ''
        btPassword.value = typeof config.password === 'string' ? config.password : ''
        btDownloadPath.value = typeof config.downloadPath === 'string' ? config.downloadPath : ''
        btMaxSize.value = typeof config.maxSize === 'string' || typeof config.maxSize === 'number' ? String(config.maxSize) : ''
        btMinDiskSize.value = typeof config.minDiskSize === 'string' || typeof config.minDiskSize === 'number' ? String(config.minDiskSize) : ''
        btAutoRemove.value = Boolean(config.autoRemove)
    } else if (hook.type === 'download') {
        downloadSuffixes.value = typeof config.suffixes === 'string' ? config.suffixes : '\\.(jpe?g|png|gif)$'
        downloadSkipHashes.value = typeof config.skipHashes === 'string' ? config.skipHashes : ''
        downloadTimeout.value = String(Number(config.timeout ?? 60) || 60)
    } else if (hook.type === 'regular') {
        regularContentRegular.value = typeof config.contentRegular === 'string' ? config.contentRegular : ''
        regularContentReplace.value = typeof config.contentReplace === 'string' ? config.contentReplace : ''
    }
}

watch(open, (value) => {
    if (!value) {
        return
    }
    resetDefaults()
    if (props.mode === 'edit' && props.hook) {
        loadFromHook(props.hook)
    }
})

function onTypeChange(next: string | number | null | undefined): void {
    type.value = String(next ?? 'webhook')
    resetDefaults()
    type.value = String(next ?? 'webhook')
}

function buildConfig(): Record<string, unknown> {
    switch (type.value) {
        case 'notification': {
            if (!notifType.value) {
                throw new Error(t('hooks.requiredField', { field: t('hooks.notificationTypeLabel') }))
            }
            if (isRemotePush.value && !/^https?:\/\/.+/i.test(notifRemoteUrl.value.trim())) {
                throw new Error(t('hooks.requiredField', { field: t('hooks.notificationRemoteUrl') }))
            }
            return {
                ...baseConfig.value,
                type: notifType.value,
                config: parseJsonField(notifConfigJson.value, t('hooks.notificationConfigJson')),
                option: parseJsonField(notifOptionJson.value, t('hooks.notificationOptionJson')),
                isMergePush: isMergePush.value,
                isMarkdown: isMarkdown.value,
                isSnippet: isSnippet.value,
                onlySummary: onlySummary.value,
                useAiSummary: useAiSummary.value,
                appendAiSummary: appendAiSummary.value,
                maxLength: Math.max(0, Math.trunc(Number(maxLength.value) || 0)),
                isRemotePush: isRemotePush.value,
                remotePushUrl: notifRemoteUrl.value.trim() || undefined,
                remoteForwardKey: notifRemoteKey.value || undefined,
            }
        }
        case 'webhook': {
            const url = webhookUrl.value.trim()
            if (!/^https?:\/\/.+/i.test(url)) {
                throw new Error(t('hooks.urlRequired'))
            }
            return {
                ...baseConfig.value,
                url,
                method: webhookMethod.value,
                timeout: Math.max(1, Math.trunc(Number(webhookTimeout.value) || 60)),
                query: parseJsonField(webhookQueryJson.value, t('hooks.webhookQueryJson'), true),
                data: parseJsonField(webhookDataJson.value, t('hooks.webhookDataJson'), true),
                headers: parseJsonField(webhookHeadersJson.value, t('hooks.webhookHeadersJson'), true),
            }
        }
        case 'aiSummary': {
            // 编辑态允许留空/保留掩码，由服务端合并保留原密钥；创建态必填
            if (props.mode !== 'edit' && !aiApiKey.value) {
                throw new Error(t('hooks.requiredField', { field: t('hooks.aiApiKey') }))
            }
            return {
                ...baseConfig.value,
                type: 'openAI',
                action: aiAction.value,
                apiKey: aiApiKey.value,
                model: aiModel.value.trim() || 'gpt-3.5-turbo',
                endpoint: aiEndpoint.value.trim() || undefined,
                prompt: aiPrompt.value.trim() || undefined,
                timeout: Math.max(1, Math.trunc(Number(aiTimeout.value) || 120)),
                temperature: Number(aiTemperature.value) || 0,
                maxContextLength: Math.max(1, Math.trunc(Number(aiMaxContext.value) || 4096)),
                maxTokens: Math.max(1, Math.trunc(Number(aiMaxTokens.value) || 2048)),
                minContentLength: Math.max(0, Math.trunc(Number(aiMinContentLength.value) || 0)),
                contentType: aiContentType.value,
                isOnlySummaryEmpty: aiOnlySummaryEmpty.value,
                isSplit: aiIsSplit.value,
                isIncludeTitle: aiIsIncludeTitle.value,
            }
        }
        case 'bitTorrent': {
            const baseUrl = btBaseUrl.value.trim()
            if (!/^https?:\/\/.+/i.test(baseUrl)) {
                throw new Error(t('hooks.urlRequired'))
            }
            if (!btUsername.value.trim()) {
                throw new Error(t('hooks.requiredField', { field: t('hooks.btUsername') }))
            }
            if (props.mode !== 'edit' && !btPassword.value) {
                throw new Error(t('hooks.requiredField', { field: t('hooks.btPassword') }))
            }
            return {
                ...baseConfig.value,
                type: 'qBittorrent',
                baseUrl,
                username: btUsername.value.trim(),
                password: btPassword.value,
                downloadPath: btDownloadPath.value.trim() || undefined,
                maxSize: btMaxSize.value.trim() || undefined,
                minDiskSize: btMinDiskSize.value.trim() || undefined,
                autoRemove: btAutoRemove.value,
            }
        }
        case 'download':
            return {
                ...baseConfig.value,
                suffixes: downloadSuffixes.value,
                skipHashes: downloadSkipHashes.value,
                timeout: Math.max(1, Math.trunc(Number(downloadTimeout.value) || 60)),
            }
        case 'regular':
            return {
                ...baseConfig.value,
                contentRegular: regularContentRegular.value,
                contentReplace: regularContentReplace.value,
            }
        default:
            return { ...baseConfig.value }
    }
}

function errorMessage(error: unknown): string {
    if (error instanceof Error && error.message) {
        return error.message
    }
    const message = (error as { data?: { message?: string } })?.data?.message
    return typeof message === 'string' && message ? message : t('hooks.saveFailed')
}

async function onSubmit(): Promise<void> {
    if (saving.value) {
        return
    }
    if (!name.value.trim()) {
        toast.danger({ title: t('hooks.nameRequired') })
        return
    }
    try {
        const config = buildConfig()
        saving.value = true
        const payload = {
            name: name.value.trim(),
            type: type.value,
            config,
            filter: filter.value,
            filterout: filterout.value,
            isReversed: isReversed.value,
            proxyConfigId: proxyConfigId.value || null,
            feedIds: selectedFeedIds.value.map(String),
        }
        if (props.mode === 'edit' && props.hook) {
            await $fetch(`/api/hooks/${props.hook.id}` as string, { method: 'PUT', body: payload })
        } else {
            await $fetch('/api/hooks', { method: 'POST', body: payload })
        }
        toast.success(t('hooks.saved'))
        open.value = false
        emit('saved')
    } catch (error: unknown) {
        toast.danger({ title: t('hooks.saveFailed'), description: errorMessage(error) })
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
        :title="mode === 'edit' ? t('hooks.formEdit') : t('hooks.formCreate')"
    >
        <CaomeiForm
            novalidate
            class="hook-form"
            @submit="onSubmit"
        >
            <CaomeiFormItem
                :label="t('hooks.nameLabel')"
                name="name"
                required
            >
                <template #default="field">
                    <CaomeiInput
                        :id="field.id"
                        v-model="name"
                        :name="field.name"
                        :placeholder="t('hooks.namePlaceholder')"
                        :aria-labelledby="field['aria-labelledby']"
                        :aria-required="field['aria-required']"
                    />
                </template>
            </CaomeiFormItem>

            <!-- 业务性宽度覆盖：Hook 表单各 Select 铺满抽屉表单列宽；caomei-ui 1.9.1/1.9.2 未变更 --caomei-select-max-width 契约，保留（非上游缺陷 workaround） -->
            <CaomeiFormItem
                :label="t('hooks.typeLabel')"
                name="type"
            >
                <template #default="field">
                    <CaomeiSelect
                        :id="field.id"
                        :model-value="type"
                        :name="field.name"
                        :options="typeOptions"
                        option-label="label"
                        option-value="value"
                        :aria-labelledby="field['aria-labelledby']"
                        style="--caomei-select-max-width: none"
                        @update:model-value="onTypeChange"
                    />
                </template>
            </CaomeiFormItem>

            <div class="switch-row">
                <CaomeiSwitch v-model="isReversed" :label="t('hooks.reversedLabel')" />
            </div>

            <CaomeiFormItem :label="t('hooks.feedsLabel')" name="feedIds">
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
                    <p class="hint">
                        {{ t('hooks.feedsHint') }}
                    </p>
                </template>
            </CaomeiFormItem>

            <CaomeiFormItem :label="t('hooks.proxyLabel')" name="proxyConfigId">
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

            <h3 class="section-title">
                {{ t('hooks.sectionConfig') }}
            </h3>

            <template v-if="type === 'notification'">
                <CaomeiFormItem :label="t('hooks.notificationTypeLabel')" name="notificationType">
                    <template #default="field">
                        <CaomeiSelect
                            :id="field.id"
                            v-model="notifType"
                            :name="field.name"
                            :options="pushOptions"
                            option-label="label"
                            option-value="value"
                            :aria-labelledby="field['aria-labelledby']"
                            style="--caomei-select-max-width: none"
                        />
                    </template>
                </CaomeiFormItem>
                <CaomeiFormItem :label="t('hooks.notificationConfigJson')" name="notificationConfig">
                    <template #default="field">
                        <CaomeiTextarea
                            :id="field.id"
                            v-model="notifConfigJson"
                            :name="field.name"
                            :rows="4"
                            spellcheck="false"
                            :aria-labelledby="field['aria-labelledby']"
                        />
                    </template>
                </CaomeiFormItem>
                <CaomeiFormItem :label="t('hooks.notificationOptionJson')" name="notificationOption">
                    <template #default="field">
                        <CaomeiTextarea
                            :id="field.id"
                            v-model="notifOptionJson"
                            :name="field.name"
                            :rows="3"
                            spellcheck="false"
                            :aria-labelledby="field['aria-labelledby']"
                        />
                    </template>
                </CaomeiFormItem>
                <CaomeiFormItem :label="t('hooks.notificationRemoteUrl')" name="remotePushUrl">
                    <template #default="field">
                        <CaomeiInput
                            :id="field.id"
                            v-model="notifRemoteUrl"
                            :name="field.name"
                            type="url"
                            placeholder="https://push.example.com"
                            :aria-labelledby="field['aria-labelledby']"
                        />
                    </template>
                </CaomeiFormItem>
                <CaomeiFormItem :label="t('hooks.notificationRemoteKey')" name="remoteForwardKey">
                    <template #default="field">
                        <CaomeiInput
                            :id="field.id"
                            v-model="notifRemoteKey"
                            :name="field.name"
                            type="password"
                            autocomplete="off"
                            :aria-labelledby="field['aria-labelledby']"
                        />
                    </template>
                </CaomeiFormItem>
                <CaomeiFormItem :label="t('hooks.maxLength')" name="maxLength">
                    <template #default="field">
                        <CaomeiInput
                            :id="field.id"
                            v-model="maxLength"
                            :name="field.name"
                            :aria-labelledby="field['aria-labelledby']"
                        />
                    </template>
                </CaomeiFormItem>
                <div class="switch-grid">
                    <CaomeiSwitch v-model="isMergePush" :label="t('hooks.isMergePush')" />
                    <CaomeiSwitch v-model="isMarkdown" :label="t('hooks.isMarkdown')" />
                    <CaomeiSwitch v-model="isSnippet" :label="t('hooks.isSnippet')" />
                    <CaomeiSwitch v-model="onlySummary" :label="t('hooks.onlySummary')" />
                    <CaomeiSwitch v-model="useAiSummary" :label="t('hooks.useAiSummary')" />
                    <CaomeiSwitch v-model="appendAiSummary" :label="t('hooks.appendAiSummary')" />
                    <CaomeiSwitch v-model="isRemotePush" :label="t('hooks.notificationRemoteUrl')" />
                </div>
            </template>

            <template v-else-if="type === 'webhook'">
                <CaomeiFormItem
                    :label="t('hooks.webhookUrl')"
                    name="webhookUrl"
                    required
                >
                    <template #default="field">
                        <CaomeiInput
                            :id="field.id"
                            v-model="webhookUrl"
                            :name="field.name"
                            type="url"
                            placeholder="https://example.com/hook"
                            :aria-labelledby="field['aria-labelledby']"
                            :aria-required="field['aria-required']"
                        />
                    </template>
                </CaomeiFormItem>
                <div class="two-column">
                    <CaomeiFormItem :label="t('hooks.webhookMethod')" name="webhookMethod">
                        <template #default="field">
                            <CaomeiSelect
                                :id="field.id"
                                v-model="webhookMethod"
                                :name="field.name"
                                :options="methodOptions"
                                option-label="label"
                                option-value="value"
                                :aria-labelledby="field['aria-labelledby']"
                                style="--caomei-select-max-width: none"
                            />
                        </template>
                    </CaomeiFormItem>
                    <CaomeiFormItem :label="t('hooks.webhookTimeout')" name="webhookTimeout">
                        <template #default="field">
                            <CaomeiInput
                                :id="field.id"
                                v-model="webhookTimeout"
                                :name="field.name"
                                :aria-labelledby="field['aria-labelledby']"
                            />
                        </template>
                    </CaomeiFormItem>
                </div>
                <CaomeiFormItem :label="t('hooks.webhookHeadersJson')" name="webhookHeaders">
                    <template #default="field">
                        <CaomeiTextarea
                            :id="field.id"
                            v-model="webhookHeadersJson"
                            :name="field.name"
                            :rows="3"
                            spellcheck="false"
                            :aria-labelledby="field['aria-labelledby']"
                        />
                    </template>
                </CaomeiFormItem>
                <CaomeiFormItem :label="t('hooks.webhookQueryJson')" name="webhookQuery">
                    <template #default="field">
                        <CaomeiTextarea
                            :id="field.id"
                            v-model="webhookQueryJson"
                            :name="field.name"
                            :rows="3"
                            spellcheck="false"
                            :aria-labelledby="field['aria-labelledby']"
                        />
                    </template>
                </CaomeiFormItem>
                <CaomeiFormItem :label="t('hooks.webhookDataJson')" name="webhookData">
                    <template #default="field">
                        <CaomeiTextarea
                            :id="field.id"
                            v-model="webhookDataJson"
                            :name="field.name"
                            :rows="3"
                            spellcheck="false"
                            :aria-labelledby="field['aria-labelledby']"
                        />
                    </template>
                </CaomeiFormItem>
            </template>

            <template v-else-if="type === 'aiSummary'">
                <div class="two-column">
                    <CaomeiFormItem :label="t('hooks.aiAction')" name="aiAction">
                        <template #default="field">
                            <CaomeiSelect
                                :id="field.id"
                                v-model="aiAction"
                                :name="field.name"
                                :options="aiActionOptions"
                                option-label="label"
                                option-value="value"
                                :aria-labelledby="field['aria-labelledby']"
                                style="--caomei-select-max-width: none"
                            />
                        </template>
                    </CaomeiFormItem>
                    <CaomeiFormItem :label="t('hooks.aiContentType')" name="aiContentType">
                        <template #default="field">
                            <CaomeiSelect
                                :id="field.id"
                                v-model="aiContentType"
                                :name="field.name"
                                :options="contentTypeOptions"
                                option-label="label"
                                option-value="value"
                                :aria-labelledby="field['aria-labelledby']"
                                style="--caomei-select-max-width: none"
                            />
                        </template>
                    </CaomeiFormItem>
                </div>
                <CaomeiFormItem
                    :label="t('hooks.aiApiKey')"
                    name="aiApiKey"
                    :required="mode === 'create'"
                >
                    <template #default="field">
                        <CaomeiInput
                            :id="field.id"
                            v-model="aiApiKey"
                            :name="field.name"
                            type="password"
                            autocomplete="off"
                            :aria-labelledby="field['aria-labelledby']"
                            :aria-describedby="field['aria-describedby']"
                            :aria-required="field['aria-required']"
                        />
                        <p class="hint">
                            {{ t('hooks.aiApiKeyHint') }}
                        </p>
                    </template>
                </CaomeiFormItem>
                <div class="two-column">
                    <CaomeiFormItem :label="t('hooks.aiModel')" name="aiModel">
                        <template #default="field">
                            <CaomeiInput
                                :id="field.id"
                                v-model="aiModel"
                                :name="field.name"
                                :aria-labelledby="field['aria-labelledby']"
                            />
                        </template>
                    </CaomeiFormItem>
                    <CaomeiFormItem :label="t('hooks.aiEndpoint')" name="aiEndpoint">
                        <template #default="field">
                            <CaomeiInput
                                :id="field.id"
                                v-model="aiEndpoint"
                                :name="field.name"
                                type="url"
                                :aria-labelledby="field['aria-labelledby']"
                            />
                        </template>
                    </CaomeiFormItem>
                </div>
                <CaomeiFormItem :label="t('hooks.aiPrompt')" name="aiPrompt">
                    <template #default="field">
                        <CaomeiTextarea
                            :id="field.id"
                            v-model="aiPrompt"
                            :name="field.name"
                            :rows="3"
                            :aria-labelledby="field['aria-labelledby']"
                        />
                    </template>
                </CaomeiFormItem>
                <div class="two-column">
                    <CaomeiFormItem :label="t('hooks.aiTimeout')" name="aiTimeout">
                        <template #default="field">
                            <CaomeiInput
                                :id="field.id"
                                v-model="aiTimeout"
                                :name="field.name"
                                :aria-labelledby="field['aria-labelledby']"
                            />
                        </template>
                    </CaomeiFormItem>
                    <CaomeiFormItem :label="t('hooks.aiTemperature')" name="aiTemperature">
                        <template #default="field">
                            <CaomeiInput
                                :id="field.id"
                                v-model="aiTemperature"
                                :name="field.name"
                                :aria-labelledby="field['aria-labelledby']"
                            />
                        </template>
                    </CaomeiFormItem>
                    <CaomeiFormItem :label="t('hooks.aiMaxContext')" name="aiMaxContext">
                        <template #default="field">
                            <CaomeiInput
                                :id="field.id"
                                v-model="aiMaxContext"
                                :name="field.name"
                                :aria-labelledby="field['aria-labelledby']"
                            />
                        </template>
                    </CaomeiFormItem>
                    <CaomeiFormItem :label="t('hooks.aiMaxTokens')" name="aiMaxTokens">
                        <template #default="field">
                            <CaomeiInput
                                :id="field.id"
                                v-model="aiMaxTokens"
                                :name="field.name"
                                :aria-labelledby="field['aria-labelledby']"
                            />
                        </template>
                    </CaomeiFormItem>
                    <CaomeiFormItem :label="t('hooks.aiMinContentLength')" name="aiMinContentLength">
                        <template #default="field">
                            <CaomeiInput
                                :id="field.id"
                                v-model="aiMinContentLength"
                                :name="field.name"
                                :aria-labelledby="field['aria-labelledby']"
                            />
                        </template>
                    </CaomeiFormItem>
                </div>
                <div class="switch-grid">
                    <CaomeiSwitch v-model="aiOnlySummaryEmpty" :label="t('hooks.aiIsOnlySummaryEmpty')" />
                    <CaomeiSwitch v-model="aiIsSplit" :label="t('hooks.aiIsSplit')" />
                    <CaomeiSwitch v-model="aiIsIncludeTitle" :label="t('hooks.aiIsIncludeTitle')" />
                </div>
            </template>

            <template v-else-if="type === 'bitTorrent'">
                <CaomeiFormItem
                    :label="t('hooks.btBaseUrl')"
                    name="btBaseUrl"
                    required
                >
                    <template #default="field">
                        <CaomeiInput
                            :id="field.id"
                            v-model="btBaseUrl"
                            :name="field.name"
                            type="url"
                            placeholder="http://localhost:8080"
                            :aria-labelledby="field['aria-labelledby']"
                            :aria-required="field['aria-required']"
                        />
                    </template>
                </CaomeiFormItem>
                <div class="two-column">
                    <CaomeiFormItem
                        :label="t('hooks.btUsername')"
                        name="btUsername"
                        required
                    >
                        <template #default="field">
                            <CaomeiInput
                                :id="field.id"
                                v-model="btUsername"
                                :name="field.name"
                                :aria-labelledby="field['aria-labelledby']"
                                :aria-required="field['aria-required']"
                            />
                        </template>
                    </CaomeiFormItem>
                    <CaomeiFormItem
                        :label="t('hooks.btPassword')"
                        name="btPassword"
                        :required="mode === 'create'"
                    >
                        <template #default="field">
                            <CaomeiInput
                                :id="field.id"
                                v-model="btPassword"
                                :name="field.name"
                                type="password"
                                autocomplete="off"
                                :aria-labelledby="field['aria-labelledby']"
                                :aria-describedby="field['aria-describedby']"
                                :aria-required="field['aria-required']"
                            />
                            <p class="hint">
                                {{ t('hooks.btPasswordHint') }}
                            </p>
                        </template>
                    </CaomeiFormItem>
                </div>
                <CaomeiFormItem :label="t('hooks.btDownloadPath')" name="btDownloadPath">
                    <template #default="field">
                        <CaomeiInput
                            :id="field.id"
                            v-model="btDownloadPath"
                            :name="field.name"
                            :aria-labelledby="field['aria-labelledby']"
                        />
                    </template>
                </CaomeiFormItem>
                <div class="two-column">
                    <CaomeiFormItem :label="t('hooks.btMaxSize')" name="btMaxSize">
                        <template #default="field">
                            <CaomeiInput
                                :id="field.id"
                                v-model="btMaxSize"
                                :name="field.name"
                                :aria-labelledby="field['aria-labelledby']"
                            />
                        </template>
                    </CaomeiFormItem>
                    <CaomeiFormItem :label="t('hooks.btMinDiskSize')" name="btMinDiskSize">
                        <template #default="field">
                            <CaomeiInput
                                :id="field.id"
                                v-model="btMinDiskSize"
                                :name="field.name"
                                :aria-labelledby="field['aria-labelledby']"
                            />
                        </template>
                    </CaomeiFormItem>
                </div>
                <div class="switch-grid">
                    <CaomeiSwitch v-model="btAutoRemove" :label="t('hooks.btAutoRemove')" />
                </div>
                <p class="hint">
                    {{ t('hooks.types.bitTorrent') }} · {{ btTypeOptions.map((item) => item.label).join(', ') }}
                </p>
            </template>

            <template v-else-if="type === 'download'">
                <CaomeiFormItem
                    :label="t('hooks.downloadSuffixes')"
                    name="downloadSuffixes"
                    required
                >
                    <template #default="field">
                        <CaomeiInput
                            :id="field.id"
                            v-model="downloadSuffixes"
                            :name="field.name"
                            :aria-labelledby="field['aria-labelledby']"
                            :aria-required="field['aria-required']"
                        />
                    </template>
                </CaomeiFormItem>
                <CaomeiFormItem :label="t('hooks.downloadSkipHashes')" name="downloadSkipHashes">
                    <template #default="field">
                        <CaomeiInput
                            :id="field.id"
                            v-model="downloadSkipHashes"
                            :name="field.name"
                            :aria-labelledby="field['aria-labelledby']"
                        />
                    </template>
                </CaomeiFormItem>
                <CaomeiFormItem :label="t('hooks.downloadTimeout')" name="downloadTimeout">
                    <template #default="field">
                        <CaomeiInput
                            :id="field.id"
                            v-model="downloadTimeout"
                            :name="field.name"
                            :aria-labelledby="field['aria-labelledby']"
                        />
                    </template>
                </CaomeiFormItem>
            </template>

            <template v-else-if="type === 'regular'">
                <CaomeiFormItem
                    :label="t('hooks.regularContentRegular')"
                    name="regularContentRegular"
                    required
                >
                    <template #default="field">
                        <CaomeiInput
                            :id="field.id"
                            v-model="regularContentRegular"
                            :name="field.name"
                            :aria-labelledby="field['aria-labelledby']"
                            :aria-required="field['aria-required']"
                        />
                    </template>
                </CaomeiFormItem>
                <CaomeiFormItem :label="t('hooks.regularContentReplace')" name="regularContentReplace">
                    <template #default="field">
                        <CaomeiInput
                            :id="field.id"
                            v-model="regularContentReplace"
                            :name="field.name"
                            :aria-labelledby="field['aria-labelledby']"
                        />
                    </template>
                </CaomeiFormItem>
            </template>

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
.hook-form {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
}

.section-title {
    margin: 0.5rem 0 0;
    font-size: var(--caomei-font-size-lg);
}

.switch-row,
.switch-grid {
    display: flex;
    flex-wrap: wrap;
    gap: 0.75rem 1rem;
}

.switch-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
}

.two-column {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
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
    margin-top: 0.5rem;
}

@media (width <= 640px) {
    .two-column,
    .switch-grid {
        grid-template-columns: minmax(0, 1fr);
    }
}
</style>
