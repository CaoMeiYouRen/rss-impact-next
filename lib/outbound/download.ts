/**
 * 流式下载到本地文件（复用 outboundRequest 的 SSRF/代理/超时/字节上限能力）
 */
import { createHash, randomUUID } from 'node:crypto'
import { createWriteStream } from 'node:fs'
import path from 'node:path'
import { Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import fs from 'fs-extra'
import { outboundRequest, type OutboundHeaders } from './request'
import type { SsrfGuardOptions } from './url-guard'

export interface DownloadToFileOptions extends SsrfGuardOptions {
    url: string
    filepath: string
    timeoutMs?: number
    proxyUrl?: string | null
    maxBytes?: number
    headers?: OutboundHeaders
}

export interface DownloadToFileResult {
    size: number
    hash: string
    contentType: string | null
}

const activeDownloads = new Map<string, Promise<DownloadToFileResult>>()

async function runDownloadToFile(options: DownloadToFileOptions): Promise<DownloadToFileResult> {
    const { url, filepath, timeoutMs = 60 * 1000, proxyUrl, maxBytes, headers, ...ssrfOptions } = options
    // 每次尝试使用唯一临时文件，避免同一文件并发下载互相覆盖/删除 .part
    const tempPath = `${filepath}.${process.pid}.${randomUUID()}.part`
    await fs.ensureDir(path.dirname(filepath))
    const response = await outboundRequest({
        url,
        method: 'GET',
        headers: {
            Referer: url,
            ...headers,
        },
        timeoutMs,
        proxyUrl,
        maxResponseBytes: maxBytes,
        responseType: 'stream',
        ...ssrfOptions,
    })
    const hash = createHash('md5')
    let size = 0
    let overflow = false
    const counter = new Transform({
        transform(chunk: Buffer, _encoding, callback) {
            const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
            size += buffer.length
            if (maxBytes !== undefined && maxBytes > 0 && size > maxBytes) {
                overflow = true
                callback(new Error('下载内容超过大小限制'))
                return
            }
            hash.update(buffer)
            callback(null, buffer)
        },
    })
    try {
        await pipeline(response.data as NodeJS.ReadableStream, counter, createWriteStream(tempPath))
        await fs.move(tempPath, filepath, { overwrite: true })
    } catch (error) {
        await fs.remove(tempPath).catch(() => undefined)
        if (overflow) {
            throw new Error('下载内容超过大小限制')
        }
        throw error instanceof Error ? error : new Error(String(error))
    }
    const contentTypeHeader: unknown = response.headers['content-type']
    let contentType: string | null = null
    if (Array.isArray(contentTypeHeader)) {
        const first: unknown = contentTypeHeader[0]
        contentType = typeof first === 'string' ? first : null
    } else if (typeof contentTypeHeader === 'string') {
        contentType = contentTypeHeader
    }
    return {
        size,
        hash: hash.digest('hex'),
        contentType,
    }
}

/** 流式下载 URL 到 filepath（唯一 .part 临时文件，成功后原子移动；同一目标文件并发请求串行复用） */
export async function downloadToFile(options: DownloadToFileOptions): Promise<DownloadToFileResult> {
    const key = path.resolve(options.filepath)
    const active = activeDownloads.get(key)
    if (active) {
        try {
            return await active
        } catch {
            // 前一次并发下载失败后允许当前调用重新尝试
        }
    }
    const task = runDownloadToFile(options)
    activeDownloads.set(key, task)
    try {
        return await task
    } finally {
        if (activeDownloads.get(key) === task) {
            activeDownloads.delete(key)
        }
    }
}
