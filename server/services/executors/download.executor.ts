/**
 * download Hook 执行器：提取正文 src URL，按后缀过滤并流式下载到资源目录
 *
 * - 同用户同 URL 跳过；跨用户同 URL 复用成功资源记录（共享文件路径）
 * - skipHashes 命中标记 skip 并删除文件
 * - 失败保留 fail 记录；SSRF/代理/超时/单文件大小上限复用共享出站层
 */
import path from 'node:path'
import { createHash } from 'node:crypto'
import fs from 'fs-extra'
import XRegExp from 'xregexp'
import type { DataSource } from 'typeorm'
import type { Article } from '@/server/entities/article.entity'
import { Resource } from '@/server/entities/resource.entity'
import type { DownloadHookConfig } from '@/lib/hooks/types'
import { downloadToFile } from '@/lib/outbound/download'
import { logger } from '@/server/utils/logger'
import { sanitizeLogText } from '@/server/utils/log-sanitize'
import { resolveResourceDownloadPath, resolveResourceMaxFileSize } from '@/server/services/resource.service'

export interface DownloadExecutorOptions {
    config: DownloadHookConfig
    articles: Article[]
    userId: string
    proxyUrl?: string | null
    dataSource: DataSource
    /** 可选任务调度器（下载子队列并发控制） */
    schedule?: (task: () => Promise<void>, url: string) => Promise<void>
    downloadPath?: string
    maxFileSize?: number
}

export interface DownloadExecutorResult {
    total: number
    success: number
    skipped: number
    failed: number
    reused: number
}

const MIME_BY_EXT: Record<string, string> = {
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.bmp': 'image/bmp',
    '.svg': 'image/svg+xml',
    '.mp3': 'audio/mpeg',
    '.m4a': 'audio/mp4',
    '.ogg': 'audio/ogg',
    '.wav': 'audio/wav',
    '.mp4': 'video/mp4',
    '.webm': 'video/webm',
    '.mkv': 'video/x-matroska',
    '.zip': 'application/zip',
    '.rar': 'application/vnd.rar',
    '.7z': 'application/x-7z-compressed',
    '.pdf': 'application/pdf',
    '.torrent': 'application/x-bittorrent',
    '.txt': 'text/plain',
}

function decodeHtmlAttr(value: string): string {
    return value
        .replace(/&amp;/gi, '&')
        .replace(/&quot;/gi, '"')
        .replace(/&#39;/gi, '\'')
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
}

/** 提取 HTML 正文中的 src URL（支持单双引号、任意标签属性顺序、去重） */
export function extractSrcUrls(html: string | null | undefined): string[] {
    if (!html) {
        return []
    }
    const urls: string[] = []
    const seen = new Set<string>()
    const regex = /<[^>]*?\ssrc\s*=\s*(?:"([^"]+)"|'([^']+)')[^>]*>/gi
    let match: RegExpExecArray | null
    while ((match = regex.exec(html)) !== null) {
        const raw = decodeHtmlAttr((match[1] ?? match[2] ?? '').trim())
        if (!raw) {
            continue
        }
        let normalized = raw
        try {
            normalized = new URL(raw).toString()
        } catch {
            // 非绝对 URL 保留原值（后续下载会被拒绝/失败）
        }
        if (!seen.has(normalized)) {
            seen.add(normalized)
            urls.push(normalized)
        }
    }
    return urls
}

function detectMime(url: string, contentType?: string | null): string {
    const normalized = contentType?.split(';')[0]?.trim()
    if (normalized && normalized !== 'application/octet-stream') {
        return normalized
    }
    try {
        const ext = path.extname(new URL(url).pathname).toLowerCase()
        return MIME_BY_EXT[ext] ?? 'application/octet-stream'
    } catch {
        return 'application/octet-stream'
    }
}

function safeExtension(url: string): string {
    try {
        const ext = path.extname(new URL(url).pathname).toLowerCase()
        return /^\.[a-z0-9]{1,16}$/i.test(ext) ? ext : ''
    } catch {
        return ''
    }
}

function parseSkipHashes(value: string | undefined): Set<string> {
    return new Set((value ?? '')
        .split(',')
        .map((item) => item.trim().toLowerCase())
        .filter(Boolean))
}

async function getMd5File(filePath: string): Promise<string> {
    const hash = createHash('md5')
    const stream = fs.createReadStream(filePath)
    for await (const chunk of stream) {
        hash.update(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array))
    }
    return hash.digest('hex')
}

export async function executeDownloadHook(options: DownloadExecutorOptions): Promise<DownloadExecutorResult> {
    const {
        config,
        articles,
        userId,
        proxyUrl,
        dataSource,
        schedule,
        downloadPath = resolveResourceDownloadPath(),
        maxFileSize = resolveResourceMaxFileSize(),
    } = options
    const result: DownloadExecutorResult = { total: 0, success: 0, skipped: 0, failed: 0, reused: 0 }
    let suffixRegex: RegExp
    try {
        suffixRegex = XRegExp(config.suffixes, 'i')
    } catch (error) {
        logger.warn(`download Hook 后缀正则无效，已跳过执行: ${sanitizeLogText(error, 200)}`)
        return result
    }
    const allUrls: string[] = []
    const seen = new Set<string>()
    for (const article of articles) {
        for (const url of extractSrcUrls(article.content)) {
            if (!suffixRegex.test(url) || seen.has(url)) {
                continue
            }
            seen.add(url)
            allUrls.push(url)
        }
    }
    result.total = allUrls.length
    if (!allUrls.length) {
        return result
    }
    const dirPath = path.resolve(downloadPath)
    await fs.ensureDir(dirPath)
    const repository = dataSource.getRepository(Resource)
    const skipHashes = parseSkipHashes(config.skipHashes)
    const timeoutMs = (config.timeout && config.timeout > 0 ? config.timeout : 60) * 1000

    const processUrl = async (url: string): Promise<void> => {
        const existing = await repository.findOne({ where: { url, userId } })
        if (existing) {
            result.skipped++
            return
        }
        const shared = await repository.findOne({ where: { url, status: 'success' } })
        if (shared?.path && await fs.pathExists(shared.path)) {
            const sharedResolved = path.resolve(shared.path)
            const sharedRelative = path.relative(dirPath, sharedResolved)
            const sharedInManagedDir = !sharedRelative.startsWith('..') && !path.isAbsolute(sharedRelative)
            if (sharedInManagedDir && path.isAbsolute(sharedResolved)) {
                const reusedIsSkip = skipHashes.has(shared.hash.toLowerCase())
                const copied = repository.create({
                    userId,
                    url,
                    name: shared.name,
                    // skip 记录不复用他人成功资源路径，避免引用保护与清理误判
                    path: reusedIsSkip ? '' : shared.path,
                    type: shared.type,
                    size: shared.size,
                    hash: shared.hash,
                    status: reusedIsSkip ? 'skip' : shared.status,
                })
                if (reusedIsSkip) {
                    result.skipped++
                } else {
                    result.reused++
                }
                await repository.save(copied)
                return
            }
        }

        const md5Name = createHash('md5').update(url).digest('hex')
        const filename = md5Name + safeExtension(url)
        const filepath = path.resolve(dirPath, filename)
        const relative = path.relative(dirPath, filepath)
        if (relative.startsWith('..') || path.isAbsolute(relative)) {
            result.failed++
            logger.warn(`下载目标路径越界，已跳过: ${sanitizeLogText(url, 200)}`)
            return
        }

        const record = repository.create({
            userId,
            url,
            name: filename,
            path: filepath,
            status: 'unknown',
            hash: '',
        })
        await repository.save(record)

        if (await fs.pathExists(filepath)) {
            try {
                const stat = await fs.stat(filepath)
                if (maxFileSize > 0 && stat.size > maxFileSize) {
                    record.size = stat.size
                    record.status = 'fail'
                    result.failed++
                    logger.warn(`已有资源文件超过大小限制，已跳过复用: ${sanitizeLogText(url, 200)}`)
                    await repository.save(record)
                    return
                }
                const hash = await getMd5File(filepath)
                const type = detectMime(url)
                record.size = stat.size
                record.hash = hash
                record.type = type
                if (skipHashes.has(hash.toLowerCase())) {
                    record.status = 'skip'
                    record.path = ''
                    await fs.remove(filepath)
                    result.skipped++
                } else {
                    record.status = 'success'
                    result.success++
                }
            } catch (error) {
                record.status = 'fail'
                result.failed++
                logger.error(`已有资源文件读取失败: ${sanitizeLogText(error, 200)}`)
            }
            await repository.save(record)
            return
        }

        try {
            const downloaded = await downloadToFile({
                url,
                filepath,
                timeoutMs,
                proxyUrl,
                maxBytes: maxFileSize > 0 ? maxFileSize : undefined,
            })
            record.size = downloaded.size
            record.hash = downloaded.hash
            record.type = detectMime(url, downloaded.contentType)
            if (skipHashes.has(downloaded.hash.toLowerCase())) {
                record.status = 'skip'
                record.path = ''
                await fs.remove(filepath)
                result.skipped++
            } else {
                record.status = 'success'
                result.success++
            }
        } catch (error) {
            record.status = 'fail'
            result.failed++
            logger.error(`资源下载失败（${sanitizeLogText(url, 200)}）: ${sanitizeLogText(error, 200)}`)
        }
        await repository.save(record)
    }

    await Promise.all(allUrls.map((url) => {
        if (schedule) {
            return schedule(() => processUrl(url), url)
        }
        return processUrl(url)
    }))
    return result
}
