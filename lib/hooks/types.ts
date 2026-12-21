/**
 * Hook 与过滤规则共享类型（不依赖数据库，可在服务端与测试复用）
 */

export type HookType = 'notification' | 'webhook' | 'download' | 'bitTorrent' | 'aiSummary' | 'regular'

export type HookLogType = 'notification' | 'webhook'

export type HookLogStatus = 'success' | 'fail' | 'unknown'

export type WebhookMethod = 'GET' | 'DELETE' | 'HEAD' | 'OPTIONS' | 'POST' | 'PUT' | 'PATCH' | 'PURGE' | 'LINK' | 'UNLINK'

export type AIAction = 'summary' | 'generateCategory'

export type AIContentType = 'text' | 'html'

export type AIResponseFormat = 'text' | 'json_object' | 'json_schema'

export type BitTorrentType = 'qBittorrent'

export interface HookFilter {
    limit?: number
    time?: number
    link?: string
    title?: string
    content?: string
    summary?: string
    author?: string
    categories?: string
    enclosureUrl?: string
    enclosureType?: string
    enclosureLength?: number | string
}

export interface HookFilterOut {
    link?: string
    title?: string
    content?: string
    summary?: string
    author?: string
    categories?: string
    enclosureUrl?: string
    enclosureType?: string
}

export interface NotificationHookConfig {
    type: string
    config: Record<string, unknown>
    option?: Record<string, unknown>
    isMergePush?: boolean
    isMarkdown?: boolean
    isSnippet?: boolean
    onlySummary?: boolean
    useAiSummary?: boolean
    appendAiSummary?: boolean
    maxLength?: number
    isRemotePush?: boolean
    remotePushUrl?: string
    remoteForwardKey?: string
}

export interface WebhookHookConfig {
    url: string
    method?: WebhookMethod
    query?: Record<string, unknown>
    data?: Record<string, unknown> | unknown[]
    headers?: Record<string, unknown>
    timeout?: number
}

export interface DownloadHookConfig {
    suffixes: string
    skipHashes?: string
    timeout?: number
}

export interface BitTorrentHookConfig {
    type: BitTorrentType
    baseUrl: string
    username: string
    password: string
    downloadPath?: string
    maxSize?: number | string
    minDiskSize?: number | string
    autoRemove?: boolean
}

export interface AISummaryHookConfig {
    type: 'openAI'
    action?: AIAction
    apiKey: string
    model?: string
    endpoint?: string
    prompt?: string
    timeout?: number
    temperature?: number
    maxContextLength?: number
    maxTokens?: number
    responseFormat?: AIResponseFormat | 'json'
    minContentLength?: number
    isOnlySummaryEmpty?: boolean
    isSplit?: boolean
    isIncludeTitle?: boolean
    contentType?: AIContentType
}

export interface RegularHookConfig {
    contentRegular: string
    contentReplace?: string
}

export type HookConfig =
    | NotificationHookConfig
    | WebhookHookConfig
    | DownloadHookConfig
    | BitTorrentHookConfig
    | AISummaryHookConfig
    | RegularHookConfig

export interface FilterableArticle {
    guid?: string | null
    link?: string | null
    title?: string | null
    content?: string | null
    summary?: string | null
    author?: string | null
    categories?: string[] | null
    enclosureUrl?: string | null
    enclosureType?: string | null
    enclosureLength?: number | null
    pubDate?: Date | string | null
}
