/**
 * 自定义查询有界内存 TTL 缓存（默认 300s，按 CACHE_EXPIRE 秒配置）
 */
export interface CachedCustomQueryResponse {
    headers: { 'Content-Type': string }
    body: string
}

export function resolveCacheTtlMs(env: NodeJS.ProcessEnv = process.env): number {
    const seconds = Number(env.CACHE_EXPIRE)
    return Number.isFinite(seconds) && seconds > 0 ? Math.trunc(seconds * 1000) : 300 * 1000
}

export class CustomQueryCache {
    private readonly store = new Map<string, { expiresAt: number, value: CachedCustomQueryResponse }>()
    private readonly maxEntries: number
    private readonly ttlMs: number
    private readonly now: () => number

    constructor(options: { maxEntries?: number, ttlMs?: number, now?: () => number } = {}) {
        this.maxEntries = options.maxEntries ?? 500
        this.ttlMs = options.ttlMs ?? resolveCacheTtlMs()
        this.now = options.now ?? (() => Date.now())
    }

    get(key: string): CachedCustomQueryResponse | null {
        const entry = this.store.get(key)
        if (!entry) {
            return null
        }
        if (entry.expiresAt <= this.now()) {
            this.store.delete(key)
            return null
        }
        // 触达后移到末尾（LRU）
        this.store.delete(key)
        this.store.set(key, entry)
        return entry.value
    }

    set(key: string, value: CachedCustomQueryResponse): void {
        if (this.store.has(key)) {
            this.store.delete(key)
        }
        this.store.set(key, { expiresAt: this.now() + this.ttlMs, value })
        while (this.store.size > this.maxEntries) {
            const oldest = this.store.keys().next().value
            if (oldest === undefined) {
                break
            }
            this.store.delete(oldest)
        }
    }

    delete(key: string): boolean {
        return this.store.delete(key)
    }

    deleteByPrefix(prefix: string): number {
        let removed = 0
        for (const key of Array.from(this.store.keys())) {
            if (key.startsWith(prefix)) {
                this.store.delete(key)
                removed++
            }
        }
        return removed
    }

    clear(): void {
        this.store.clear()
    }

    get size(): number {
        return this.store.size
    }
}

export const customQueryCache = new CustomQueryCache()
