/**
 * bitTorrent Hook 执行器（qBittorrent）
 *
 * - 仅处理 enclosureType=application/x-bittorrent 且有 enclosureUrl 的文章
 * - magnet 直接解析；http(s) 种子经共享出站层下载并解析 infoHash
 * - 按 hash/URL 去重；体积/磁盘不足标 skip 并仅移除本 Hook 管理的种子
 * - 体积未知时退避轮询 getTorrent 更新 Resource 与文章 enclosureLength
 * - autoRemove 默认关闭；开启时仅清理当前用户受管 Resource 对应的 seed
 */
import type { DataSource } from 'typeorm'
import { buildMagnetUri, parseMagnetUri, parseTorrentBuffer } from './torrent-parser'
import { Article } from '@/server/entities/article.entity'
import { Resource } from '@/server/entities/resource.entity'
import type { BitTorrentHookConfig } from '@/lib/hooks/types'
import { parseDataSize } from '@/lib/utils/bytes'
import { outboundRequest } from '@/lib/outbound/request'
import { assertSafeUrl } from '@/lib/outbound/url-guard'
import { QBittorrentClient, type QbTorrentInfo } from '@/server/services/qbittorrent.client'
import { logger } from '@/server/utils/logger'
import { sanitizeLogText } from '@/server/utils/log-sanitize'
import { retryBackoff } from '@/lib/rss/retry'

export interface BitTorrentExecutorOptions {
    config: BitTorrentHookConfig
    articles: Article[]
    userId: string
    proxyUrl?: string | null
    dataSource: DataSource
    schedule?: (task: () => Promise<void>, article: Article) => Promise<void>
    /** 体积未知轮询参数（默认 10 次 / 10s / 10m） */
    pollOptions?: {
        maxRetries?: number
        initialInterval?: number
        maxInterval?: number
    }
    clientFactory?: (options: {
        baseUrl: string
        username: string
        password: string
        proxyUrl?: string | null
        timeoutMs?: number
    }) => QBittorrentClient
}

export interface BitTorrentExecutorResult {
    total: number
    success: number
    skipped: number
    failed: number
}

function isMagnet(url: string): boolean {
    return /^magnet:/i.test(url)
}

function isHttp(url: string): boolean {
    return /^https?:\/\//i.test(url)
}

function resolveSize(article: Article): number {
    if (article.enclosureLength === 1) {
        article.enclosureLength = 0
    }
    return typeof article.enclosureLength === 'number' && article.enclosureLength > 0
        ? article.enclosureLength
        : 0
}

function getTorrentSize(torrent: QbTorrentInfo | null): number {
    if (!torrent) {
        return 0
    }
    const candidates = [torrent.total_size, torrent.totalSize, torrent.size, torrent.downloaded]
    for (const candidate of candidates) {
        if (typeof candidate === 'number' && Number.isFinite(candidate) && candidate > 0) {
            return candidate
        }
    }
    return 0
}

function mapTorrentState(state: unknown): Resource['status'] {
    switch (state) {
        case 'error':
            return 'fail'
        case 'warning':
        case 'downloading':
        case 'seeding':
        case 'paused':
        case 'queued':
        case 'uploading':
        case 'stalledUP':
        case 'stalledDL':
            return 'success'
        default:
            return 'unknown'
    }
}

function parseThreshold(value: string | number | undefined): number {
    if (value === undefined) {
        return 0
    }
    const parsed = parseDataSize(value)
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0
}

export async function executeBitTorrentHook(options: BitTorrentExecutorOptions): Promise<BitTorrentExecutorResult> {
    const {
        config,
        articles,
        userId,
        proxyUrl,
        dataSource,
        schedule,
        pollOptions,
        clientFactory,
    } = options
    const result: BitTorrentExecutorResult = { total: 0, success: 0, skipped: 0, failed: 0 }
    const btArticles = articles.filter((article) => article.enclosureType === 'application/x-bittorrent' && article.enclosureUrl)
    result.total = btArticles.length
    if (!btArticles.length) {
        return result
    }
    if (config?.type !== 'qBittorrent') {
        logger.warn(`不支持的 BT 下载器类型：${sanitizeLogText(String(config?.type ?? ''), 64)}`)
        result.failed = btArticles.length
        return result
    }
    try {
        await assertSafeUrl(config.baseUrl, { resolve: true })
    } catch (error) {
        logger.warn(`qBittorrent 地址被安全策略拒绝（${sanitizeLogText(config.baseUrl, 120)}）: ${sanitizeLogText(error, 200)}`)
        result.failed = btArticles.length
        return result
    }
    const maxSize = parseThreshold(config.maxSize)
    const minDiskSize = parseThreshold(config.minDiskSize)
    const autoRemove = config.autoRemove === true
    const timeoutMs = 60 * 1000
    const createClient = clientFactory ?? ((clientOptions) => new QBittorrentClient(clientOptions))
    const client = createClient({
        baseUrl: config.baseUrl,
        username: config.username,
        password: config.password,
        proxyUrl,
        timeoutMs,
    })
    const repository = dataSource.getRepository(Resource)
    const articleRepository = dataSource.getRepository(Article)
    const downloadPath = config.downloadPath ?? ''
    const maxRetries = pollOptions?.maxRetries ?? 10
    const initialInterval = pollOptions?.initialInterval ?? 10 * 1000
    const maxInterval = pollOptions?.maxInterval ?? 10 * 60 * 1000

    const freeUpManagedTorrents = async (needBytes: number): Promise<boolean> => {
        const managed = await repository.find({
            where: { userId, type: 'application/x-bittorrent', status: 'success' },
        })
        const candidates = managed
            .filter((item) => item.hash && (item.size ?? 0) > 0)
            .sort((a, b) => (b.size ?? 0) - (a.size ?? 0))
        let freed = 0
        for (const item of candidates) {
            if (freed >= needBytes) {
                break
            }
            try {
                // 仅清理当前 qBittorrent 实例上确实存在的受管种子，避免误删其他实例同 hash 种子
                const torrentInfo = await client.getTorrent(item.hash)
                if (!torrentInfo) {
                    continue
                }
                // 共享实例场景下，若其他记录仍持有同 hash 成功资源则跳过，避免影响其他用户种子
                const sameHashSuccessCount = await repository.count({ where: { hash: item.hash, status: 'success' } })
                if (sameHashSuccessCount > 1) {
                    continue
                }
                await client.removeTorrent(item.hash, true)
                item.status = 'skip'
                item.path = ''
                await repository.save(item)
                freed += item.size ?? 0
            } catch (error) {
                logger.warn(`自动清理受管种子失败（${sanitizeLogText(item.hash, 64)}）: ${sanitizeLogText(error, 200)}`)
                break
            }
        }
        return freed >= needBytes
    }

    const processArticle = async (article: Article): Promise<void> => {
        const url = article.enclosureUrl!
        try {
            if (await repository.findOneBy({ userId, url })) {
                result.skipped++
                return
            }
            let parsed: { hash: string, name: string, size: number, tracker?: string }
            let isTorrentHttp = false
            let torrentBuffer: Buffer | null = null
            if (isMagnet(url)) {
                const magnet = parseMagnetUri(url)
                if (!magnet) {
                    result.failed++
                    logger.warn(`无法解析磁力链接（${sanitizeLogText(url, 120)}）`)
                    return
                }
                parsed = magnet
            } else if (isHttp(url)) {
                isTorrentHttp = true
                const response = await outboundRequest({
                    url,
                    method: 'GET',
                    timeoutMs,
                    proxyUrl,
                    maxResponseBytes: 5 * 1024 * 1024,
                    responseType: 'buffer',
                })
                torrentBuffer = response.data as Buffer
                parsed = parseTorrentBuffer(torrentBuffer)
            } else {
                result.failed++
                logger.warn(`不支持的 BitTorrent 资源类型（${sanitizeLogText(url, 120)}）`)
                return
            }
            const hash = parsed.hash.toLowerCase()
            if (!hash) {
                result.failed++
                return
            }
            const existingByHash = await repository.findOneBy({ userId, hash })
            if (existingByHash) {
                if (!article.enclosureLength && existingByHash.size) {
                    article.enclosureLength = existingByHash.size
                    await articleRepository.save(article)
                }
                result.skipped++
                return
            }
            let name = parsed.name || url.slice(0, 128)
            const size = parsed.size || resolveSize(article)
            const magnetUri = isTorrentHttp
                ? url
                : buildMagnetUri({ hash, name, size, tracker: parsed.tracker })
            const record = repository.create({
                userId,
                url: magnetUri,
                name,
                path: '',
                type: 'application/x-bittorrent',
                size,
                hash,
                status: size > 0 ? 'success' : 'unknown',
            })
            if (maxSize > 0 && size > 0 && maxSize <= size) {
                record.status = 'skip'
                await repository.save(record)
                result.skipped++
                logger.warn(`资源 ${sanitizeLogText(name, 120)} 超过最大体积限制，已跳过`)
                return
            }
            if (minDiskSize > 0) {
                const mainData = await client.getMainData()
                const freeSpace = mainData?.server_state?.free_space_on_disk ?? 0
                if (freeSpace < minDiskSize) {
                    if (autoRemove) {
                        await freeUpManagedTorrents(minDiskSize - freeSpace)
                        const refreshed = await client.getMainData()
                        const newFree = refreshed?.server_state?.free_space_on_disk ?? freeSpace
                        if (newFree < minDiskSize) {
                            record.status = 'skip'
                            await repository.save(record)
                            result.skipped++
                            logger.warn('qBittorrent 磁盘空间不足，已跳过资源')
                            return
                        }
                    } else {
                        record.status = 'skip'
                        await repository.save(record)
                        result.skipped++
                        logger.warn('qBittorrent 磁盘空间不足，已跳过资源')
                        return
                    }
                }
            }
            await repository.save(record)
            try {
                if (isTorrentHttp && torrentBuffer) {
                    await client.addTorrent(torrentBuffer, { savepath: downloadPath })
                } else {
                    await client.addMagnet(url, { savepath: downloadPath })
                }
            } catch (error) {
                record.status = 'fail'
                await repository.save(record)
                result.failed++
                logger.error(`添加种子失败（${sanitizeLogText(hash, 64)}）: ${sanitizeLogText(error, 200)}`)
                return
            }
            if (size > 0) {
                if (!article.enclosureLength) {
                    article.enclosureLength = size
                    await articleRepository.save(article)
                }
                result.success++
                return
            }
            // 体积未知：退避轮询 qBittorrent 元数据
            const pollState: { info: QbTorrentInfo | null } = { info: null }
            let resolvedSize = 0
            try {
                resolvedSize = await retryBackoff(async () => {
                    const info = await client.getTorrent(hash)
                    if (info) {
                        pollState.info = info
                    }
                    const total = getTorrentSize(info)
                    if (total <= 0) {
                        throw new Error('种子大小尚未解析')
                    }
                    return total
                }, {
                    maxRetries,
                    initialInterval,
                    maxInterval,
                })
            } catch (error) {
                record.status = 'fail'
                await repository.save(record)
                result.failed++
                logger.warn(`轮询种子信息未解析出大小（${sanitizeLogText(hash, 64)}）: ${sanitizeLogText(error, 200)}`)
                return
            }
            if (resolvedSize > 0) {
                record.size = resolvedSize
                if (pollState.info?.name) {
                    record.name = pollState.info.name
                    name = pollState.info.name
                }
                record.status = mapTorrentState(pollState.info?.state)
                if (maxSize > 0 && maxSize <= resolvedSize) {
                    record.status = 'skip'
                    await repository.save(record)
                    await client.removeTorrent(hash, true)
                    result.skipped++
                    logger.warn(`资源 ${sanitizeLogText(name, 120)} 超过最大体积限制，已移除`)
                    return
                }
                if (!article.enclosureLength) {
                    article.enclosureLength = resolvedSize
                    await articleRepository.save(article)
                }
                await repository.save(record)
                if (record.status === 'fail') {
                    result.failed++
                } else {
                    result.success++
                }
            }
        } catch (error) {
            result.failed++
            logger.error(`BitTorrent 执行失败（${sanitizeLogText(url, 120)}）: ${sanitizeLogText(error, 200)}`)
        }
    }

    await Promise.all(btArticles.map((article) => {
        if (schedule) {
            return schedule(() => processArticle(article), article)
        }
        return processArticle(article)
    }))
    return result
}
