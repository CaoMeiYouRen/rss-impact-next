/**
 * 最小 qBittorrent WebAPI 客户端（基于共享出站层，支持 SSRF/代理/超时）
 *
 * 仅实现 Hook 所需能力：登录、addMagnet、addTorrent、getMainData、
 * listTorrents、getTorrent、removeTorrent；不记录密码/Cookie。
 */
import { outboundRequest } from '@/lib/outbound/request'

export interface QBittorrentClientOptions {
    baseUrl: string
    username: string
    password: string
    proxyUrl?: string | null
    timeoutMs?: number
}

export interface QbTorrentInfo {
    hash?: string
    name?: string
    size?: number
    total_size?: number
    totalSize?: number
    downloaded?: number
    state?: string
    tracker?: string
    raw?: Record<string, unknown>
    [key: string]: unknown
}

export class QBittorrentClient {
    private readonly baseUrl: string
    private readonly username: string
    private readonly password: string
    private readonly proxyUrl: string | null
    private readonly timeoutMs: number
    private cookie: string | null = null

    constructor(options: QBittorrentClientOptions) {
        this.baseUrl = options.baseUrl.replace(/\/+$/u, '')
        this.username = options.username
        this.password = options.password
        this.proxyUrl = options.proxyUrl ?? null
        this.timeoutMs = options.timeoutMs ?? 60 * 1000
    }

    private apiUrl(path: string, query?: Record<string, unknown>): string {
        return outboundRequestUrl(`${this.baseUrl}/api/v2/${path}`, query)
    }

    private parseCookie(headers: Record<string, unknown>): string | null {
        const setCookie: unknown = headers['set-cookie']
        let values: string[] = []
        if (Array.isArray(setCookie)) {
            values = setCookie.map((item) => String(item))
        } else if (typeof setCookie === 'string') {
            values = [setCookie]
        }
        for (const value of values) {
            const match = /(?:^|,\s*)(SID=[^;]+)/i.exec(value)
            if (match?.[1]) {
                return match[1]
            }
        }
        return null
    }

    private async login(): Promise<void> {
        const body = `username=${encodeURIComponent(this.username)}&password=${encodeURIComponent(this.password)}`
        const response = await outboundRequest({
            url: this.apiUrl('auth/login'),
            method: 'POST',
            headers: {
                'content-type': 'application/x-www-form-urlencoded',
                Referer: this.baseUrl,
            },
            data: body,
            timeoutMs: this.timeoutMs,
            proxyUrl: this.proxyUrl,
            responseType: 'text',
        })
        const text = typeof response.data === 'string' ? response.data.trim() : ''
        if (text && !/^Ok\.?$/i.test(text) && /Fails/i.test(text)) {
            throw new Error('qBittorrent 登录失败')
        }
        const cookie = this.parseCookie(response.headers)
        if (!cookie) {
            throw new Error('qBittorrent 登录未返回会话 Cookie')
        }
        this.cookie = cookie
    }

    private async ensureLogin(): Promise<void> {
        if (!this.cookie) {
            await this.login()
        }
    }

    private async performRequest<T = unknown>(options: {
        path: string
        method?: string
        query?: Record<string, unknown>
        headers?: Record<string, string>
        data?: unknown
        responseType?: 'auto' | 'text' | 'json' | 'buffer'
    }): Promise<T> {
        const response = await outboundRequest({
            url: this.apiUrl(options.path, options.query),
            method: options.method ?? 'GET',
            headers: {
                Referer: this.baseUrl,
                Cookie: this.cookie ?? '',
                ...options.headers,
            },
            data: options.data,
            timeoutMs: this.timeoutMs,
            proxyUrl: this.proxyUrl,
            responseType: options.responseType ?? 'auto',
        })
        return response.data as T
    }

    private async request<T = unknown>(options: {
        path: string
        method?: string
        query?: Record<string, unknown>
        headers?: Record<string, string>
        data?: unknown
        responseType?: 'auto' | 'text' | 'json' | 'buffer'
        retryLogin?: boolean
    }): Promise<T> {
        await this.ensureLogin()
        try {
            return await this.performRequest<T>(options)
        } catch (error) {
            if (options.retryLogin !== false && isSessionExpiredError(error)) {
                // 会话过期：清除 Cookie 重新登录后重试一次
                this.cookie = null
                await this.ensureLogin()
                return this.performRequest<T>(options)
            }
            throw error
        }
    }

    async addMagnet(magnet: string, options: { savepath?: string } = {}): Promise<void> {
        const params = [`urls=${encodeURIComponent(magnet)}`]
        if (options.savepath) {
            params.push(`savepath=${encodeURIComponent(options.savepath)}`)
        }
        const text = await this.request<string>({
            path: 'torrents/add',
            method: 'POST',
            headers: { 'content-type': 'application/x-www-form-urlencoded' },
            data: params.join('&'),
            responseType: 'text',
        })
        assertAddTorrentAccepted(text)
    }

    async addTorrent(torrent: Buffer, options: { savepath?: string } = {}): Promise<void> {
        const boundary = `----rss-impact-${Date.now()}`
        const parts: Buffer[] = []
        const field = (name: string, value: string) => {
            parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`))
        }
        if (options.savepath) {
            field('savepath', options.savepath)
        }
        parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="torrents"; filename="file.torrent"\r\nContent-Type: application/x-bittorrent\r\n\r\n`))
        parts.push(torrent)
        parts.push(Buffer.from(`\r\n--${boundary}--\r\n`))
        const text = await this.request<string>({
            path: 'torrents/add',
            method: 'POST',
            headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
            data: Buffer.concat(parts),
            responseType: 'text',
        })
        assertAddTorrentAccepted(text)
    }

    async getMainData(): Promise<{ server_state?: { free_space_on_disk?: number } }> {
        const data = await this.request<unknown>({
            path: 'sync/maindata',
            query: { rid: 0 },
            responseType: 'auto',
        })
        return parseJsonObject(data)
    }

    async listTorrents(options: { sort?: string, reverse?: boolean } = {}): Promise<QbTorrentInfo[]> {
        const data = await this.request<unknown>({
            path: 'torrents/info',
            query: options.sort ? { sort: options.sort, reverse: options.reverse ? 1 : 0 } : undefined,
            responseType: 'auto',
        })
        const parsed = parseJsonValue(data)
        return Array.isArray(parsed) ? parsed as QbTorrentInfo[] : []
    }

    async getTorrent(hash: string): Promise<QbTorrentInfo | null> {
        const list = await this.listTorrentsWithHashes(hash)
        return list[0] ?? null
    }

    private async listTorrentsWithHashes(hash: string): Promise<QbTorrentInfo[]> {
        const data = await this.request<unknown>({
            path: 'torrents/info',
            query: { hashes: hash },
            responseType: 'auto',
        })
        const parsed = parseJsonValue(data)
        return Array.isArray(parsed) ? parsed as QbTorrentInfo[] : []
    }

    async removeTorrent(hash: string, deleteFiles = true): Promise<boolean> {
        const body = `hashes=${encodeURIComponent(hash)}&deleteFiles=${deleteFiles ? 'true' : 'false'}`
        await this.request({
            path: 'torrents/delete',
            method: 'POST',
            headers: { 'content-type': 'application/x-www-form-urlencoded' },
            data: body,
            responseType: 'text',
        })
        return true
    }
}

function isSessionExpiredError(error: unknown): boolean {
    if (!error || typeof error !== 'object') {
        return false
    }
    const directStatus = (error as { status?: unknown }).status
    const responseStatus = (error as { response?: { status?: unknown } }).response?.status
    const status = directStatus ?? responseStatus
    return status === 401 || status === 403
}

function assertAddTorrentAccepted(value: unknown): void {
    if (typeof value === 'string' && /Fails/i.test(value)) {
        throw new Error('qBittorrent 添加种子失败')
    }
}

function parseJsonValue(value: unknown): unknown {
    if (typeof value === 'string') {
        try {
            return JSON.parse(value) as unknown
        } catch {
            return null
        }
    }
    return value
}

function parseJsonObject(value: unknown): Record<string, unknown> {
    const parsed = parseJsonValue(value)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? parsed as Record<string, unknown>
        : {}
}

function outboundRequestUrl(base: string, query?: Record<string, unknown>): string {
    if (!query) {
        return base
    }
    const url = new URL(base)
    for (const [key, value] of Object.entries(query)) {
        if (value !== undefined && value !== null) {
            let text: string
            if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') {
                text = String(value)
            } else {
                try {
                    text = JSON.stringify(value) ?? ''
                } catch {
                    text = ''
                }
            }
            url.searchParams.set(key, text)
        }
    }
    return url.toString()
}
