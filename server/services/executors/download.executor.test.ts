import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { createHash } from 'node:crypto'
import { mkdtemp, readdir, readFile, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { DataSource } from 'typeorm'
import { executeDownloadHook, extractSrcUrls } from './download.executor'
import { SnakeCaseNamingStrategy } from '@/server/database/naming-strategy'
import { Article } from '@/server/entities/article.entity'
import { Category } from '@/server/entities/category.entity'
import { CustomQuery } from '@/server/entities/custom-query.entity'
import { DailyCount } from '@/server/entities/daily-count.entity'
import { Feed } from '@/server/entities/feed.entity'
import { Hook } from '@/server/entities/hook.entity'
import { HookLog } from '@/server/entities/hook-log.entity'
import { ProxyConfig } from '@/server/entities/proxy-config.entity'
import { Resource } from '@/server/entities/resource.entity'

const ENTITIES = [Category, Feed, Article, ProxyConfig, Hook, HookLog, CustomQuery, Resource, DailyCount]

let server: Server
let baseUrl: string
let requests: string[] = []

const pngContent = Buffer.from('fake-png-content')
const pngHash = createHash('md5').update(pngContent).digest('hex')
const otherHash = createHash('md5').update('another-file').digest('hex')

beforeAll(async () => {
    server = createServer((req: IncomingMessage, res: ServerResponse) => {
        const pathname = new URL(req.url ?? '/', 'http://127.0.0.1').pathname
        requests.push(pathname)
        if (pathname === '/files/image.png') {
            res.writeHead(200, { 'content-type': 'image/png' })
            res.end(pngContent)
            return
        }
        if (pathname === '/files/other.png') {
            res.writeHead(200, { 'content-type': 'image/png' })
            res.end('another-file')
            return
        }
        if (pathname === '/files/large.png') {
            res.writeHead(200, { 'content-type': 'image/png' })
            res.end(Buffer.alloc(2048, 'a'))
            return
        }
        if (pathname === '/files/slow.png') {
            setTimeout(() => {
                res.writeHead(200, { 'content-type': 'image/png' })
                res.end(pngContent)
            }, 60)
            return
        }
        res.writeHead(404, { 'content-type': 'text/plain' })
        res.end('Not Found')
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()))
    const address = server.address()
    const port = typeof address === 'object' && address ? address.port : 0
    baseUrl = `http://127.0.0.1:${port}`
})

afterAll(async () => {
    server.closeAllConnections?.()
    await new Promise<void>((resolve) => server.close(() => resolve()))
})

function article(content: string | null, overrides: Partial<Article> = {}): Article {
    return {
        id: 'article-1',
        userId: 'user-1',
        guid: 'guid-1',
        title: '文章',
        content,
        ...overrides,
    } as Article
}

describe('download Hook 执行器', () => {
    let ds: DataSource
    let tempDir: string

    beforeEach(async () => {
        const saved = process.env.SSRF_ALLOW_PRIVATE_NETWORK
        process.env.SSRF_ALLOW_PRIVATE_NETWORK = 'true'
        void saved
        requests = []
        tempDir = await mkdtemp(path.join(tmpdir(), 'rss-impact-download-'))
        ds = new DataSource({
            type: 'better-sqlite3',
            database: ':memory:',
            namingStrategy: new SnakeCaseNamingStrategy(),
            synchronize: true,
            entities: ENTITIES,
        })
        await ds.initialize()
    })

    afterEach(async () => {
        await ds?.destroy()
        delete process.env.SSRF_ALLOW_PRIVATE_NETWORK
        await rm(tempDir, { recursive: true, force: true })
    })

    it('提取正文 src URL：支持单双引号/属性顺序/实体解码并去重', () => {
        const html = `
          <img class="x" src="${baseUrl}/a.png?a=1&amp;b=2" />
          <video><source src='${baseUrl}/b.mp4' /></video>
          <img src="${baseUrl}/a.png?a=1&b=2">
          <div data-src="${baseUrl}/ignored.png"></div>
          <img src="/relative.png">
        `
        expect(extractSrcUrls(html)).toEqual([
            `${baseUrl}/a.png?a=1&b=2`,
            `${baseUrl}/b.mp4`,
            '/relative.png',
        ])
        expect(extractSrcUrls(null)).toEqual([])
    })

    it('下载成功：流式写入、MD5/大小/MIME 入库，重复 URL 跳过', async () => {
        const url = `${baseUrl}/files/image.png`
        const config = { suffixes: '\\.(png|jpg)$', timeout: 10, skipHashes: '' }
        const first = await executeDownloadHook({
            config,
            articles: [article(`<img src="${url}">`)],
            userId: 'user-1',
            dataSource: ds,
            downloadPath: tempDir,
            maxFileSize: 1024 * 1024,
        })
        expect(first).toEqual({ total: 1, success: 1, skipped: 0, failed: 0, reused: 0 })
        const repo = ds.getRepository(Resource)
        const resource = await repo.findOneByOrFail({ userId: 'user-1', url })
        expect(resource).toMatchObject({ status: 'success', hash: pngHash, size: pngContent.length, type: 'image/png' })
        expect(resource.path).toBeTruthy()
        expect(await readFile(resource.path!)).toEqual(pngContent)

        const second = await executeDownloadHook({
            config,
            articles: [article(`<img src="${url}">`)],
            userId: 'user-1',
            dataSource: ds,
            downloadPath: tempDir,
        })
        expect(second).toEqual({ total: 1, success: 0, skipped: 1, failed: 0, reused: 0 })
        expect(requests.filter((item) => item === '/files/image.png')).toHaveLength(1)

        // 跨用户同 URL 复用资源记录与文件，不重复下载
        const shared = await executeDownloadHook({
            config,
            articles: [article(`<img src="${url}">`)],
            userId: 'user-2',
            dataSource: ds,
            downloadPath: tempDir,
        })
        expect(shared).toEqual({ total: 1, success: 0, skipped: 0, failed: 0, reused: 1 })
        const user2Resource = await repo.findOneByOrFail({ userId: 'user-2', url })
        expect(user2Resource.path).toBe(resource.path)
        expect(user2Resource.hash).toBe(pngHash)
        expect(requests.filter((item) => item === '/files/image.png')).toHaveLength(1)
    })

    it('skipHashes 命中标记 skip 并删除文件', async () => {
        const url = `${baseUrl}/files/other.png`
        const result = await executeDownloadHook({
            config: { suffixes: '\\.png$', timeout: 10, skipHashes: otherHash },
            articles: [article(`<img src="${baseUrl}/files/image.png"><img src="${url}">`)],
            userId: 'user-1',
            dataSource: ds,
            downloadPath: tempDir,
        })
        expect(result.success).toBe(1)
        expect(result.skipped).toBe(1)
        const skipped = await ds.getRepository(Resource).findOneByOrFail({ userId: 'user-1', url })
        expect(skipped.status).toBe('skip')
        expect(skipped.path).toBe('')
        await expect(stat(skipped.path ?? path.join(tempDir, 'none'))).rejects.toThrow()
    })

    it('超过文件大小上限/HTTP 错误/SSRF 拒绝均标记 fail 保留记录', async () => {
        const result = await executeDownloadHook({
            config: { suffixes: '\\.(png)$', timeout: 10, skipHashes: '' },
            articles: [article(`<img src="${baseUrl}/files/large.png"><img src="${baseUrl}/missing.png"><img src="http://169.254.169.254/latest/meta-data.png">`)],
            userId: 'user-1',
            dataSource: ds,
            downloadPath: tempDir,
            maxFileSize: 100,
        })
        expect(result.failed).toBe(3)
        const resources = await ds.getRepository(Resource).find({ where: { userId: 'user-1' } })
        expect(resources).toHaveLength(3)
        expect(resources.every((item) => item.status === 'fail')).toBe(true)
    })

    it('后缀不匹配不下载；文件已存在时复用并入库', async () => {
        const url = `${baseUrl}/files/image.png`
        await executeDownloadHook({
            config: { suffixes: '\\.png$', timeout: 10, skipHashes: '' },
            articles: [article(`<img src="${url}">`)],
            userId: 'user-1',
            dataSource: ds,
            downloadPath: tempDir,
        })
        // 删除记录但保留文件，模拟目录已有文件
        await ds.getRepository(Resource).clear()
        requests = []
        const result = await executeDownloadHook({
            config: { suffixes: '\\.png$', timeout: 10, skipHashes: '' },
            articles: [article(`<img src="${url}">`)],
            userId: 'user-1',
            dataSource: ds,
            downloadPath: tempDir,
        })
        expect(result.success).toBe(1)
        expect(requests).toHaveLength(0)

        const none = await executeDownloadHook({
            config: { suffixes: '\\.pdf$', timeout: 10, skipHashes: '' },
            articles: [article(`<img src="${baseUrl}/files/image.png">`)],
            userId: 'user-1',
            dataSource: ds,
            downloadPath: tempDir,
        })
        expect(none.total).toBe(0)
    })

    it('同一 URL 并发下载互斥且不残留临时文件', async () => {
        const url = `${baseUrl}/files/slow.png`
        const config = { suffixes: '\\.png$', timeout: 10, skipHashes: '' }
        const [first, second] = await Promise.all([
            executeDownloadHook({
                config,
                articles: [article(`<img src="${url}">`)],
                userId: 'user-1',
                dataSource: ds,
                downloadPath: tempDir,
            }),
            executeDownloadHook({
                config,
                articles: [article(`<img src="${url}">`)],
                userId: 'user-1',
                dataSource: ds,
                downloadPath: tempDir,
            }),
        ])
        expect(first.success + second.success).toBeGreaterThanOrEqual(1)
        expect(requests.filter((item) => item === '/files/slow.png')).toHaveLength(1)
        const entries = await readdir(tempDir)
        expect(entries.filter((name) => name.endsWith('.part'))).toEqual([])
        const resources = await ds.getRepository(Resource).find({ where: { userId: 'user-1', url } })
        expect(resources.length).toBeGreaterThan(0)
        expect(resources.every((item) => item.status === 'success')).toBe(true)
    })

    it('已存在文件复用前重新校验最大文件大小', async () => {
        const url = `${baseUrl}/files/image.png`
        await executeDownloadHook({
            config: { suffixes: '\\.png$', timeout: 10, skipHashes: '' },
            articles: [article(`<img src="${url}">`)],
            userId: 'user-1',
            dataSource: ds,
            downloadPath: tempDir,
        })
        await ds.getRepository(Resource).clear()
        const result = await executeDownloadHook({
            config: { suffixes: '\\.png$', timeout: 10, skipHashes: '' },
            articles: [article(`<img src="${url}">`)],
            userId: 'user-1',
            dataSource: ds,
            downloadPath: tempDir,
            maxFileSize: 5,
        })
        expect(result.failed).toBe(1)
        const resource = await ds.getRepository(Resource).findOneByOrFail({ userId: 'user-1', url })
        expect(resource.status).toBe('fail')
    })

    it('跨用户跳过资源不复用共享文件路径且不删除共享文件', async () => {
        const url = `${baseUrl}/files/image.png`
        await executeDownloadHook({
            config: { suffixes: '\\.png$', timeout: 10, skipHashes: '' },
            articles: [article(`<img src="${url}">`)],
            userId: 'user-1',
            dataSource: ds,
            downloadPath: tempDir,
        })
        const shared = await ds.getRepository(Resource).findOneByOrFail({ userId: 'user-1', url })
        const result = await executeDownloadHook({
            config: { suffixes: '\\.png$', timeout: 10, skipHashes: pngHash },
            articles: [article(`<img src="${url}">`)],
            userId: 'user-2',
            dataSource: ds,
            downloadPath: tempDir,
        })
        expect(result).toMatchObject({ skipped: 1, reused: 0, success: 0, failed: 0 })
        const copied = await ds.getRepository(Resource).findOneByOrFail({ userId: 'user-2', url })
        expect(copied.status).toBe('skip')
        expect(copied.path).toBe('')
        expect(await readFile(shared.path!)).toEqual(pngContent)
    })
})
