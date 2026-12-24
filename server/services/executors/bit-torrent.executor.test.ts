import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { createHash } from 'node:crypto'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { DataSource } from 'typeorm'
import { executeBitTorrentHook } from './bit-torrent.executor'
import { encodeBencode } from './torrent-test-helper'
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
import type { BitTorrentHookConfig } from '@/lib/hooks/types'

const ENTITIES = [Category, Feed, Article, ProxyConfig, Hook, HookLog, CustomQuery, Resource, DailyCount]

let server: Server
let baseUrl: string
let loginCount = 0
let addMagnetCount = 0
let addTorrentCount = 0
let addTorrentBody = Buffer.alloc(0)
let removedHashes: string[] = []
let freeSpace = 10 * 1024 * 1024
let torrentLookup: (hash: string, call: number) => Record<string, unknown> | null = () => null
let torrentCallCounts = new Map<string, number>()
let addResponseText = 'Ok.'
let expireRequests = 0

function readBody(req: IncomingMessage): Promise<Buffer> {
    return new Promise((resolve, reject) => {
        const chunks: Buffer[] = []
        req.on('data', (chunk: Buffer) => chunks.push(Buffer.from(chunk)))
        req.on('end', () => resolve(Buffer.concat(chunks)))
        req.on('error', reject)
    })
}

const torrentInfo = { name: 'HTTP 种子', length: 4096, 'piece length': 16384, pieces: 'x' }
const torrentHash = createHash('sha1').update(encodeBencode(torrentInfo)).digest('hex')
const torrentBuffer = encodeBencode({
    announce: 'https://tracker.example.com/announce',
    info: torrentInfo,
})

beforeAll(async () => {
    server = createServer((req: IncomingMessage, res: ServerResponse) => {
        void (async () => {
            const parsed = new URL(req.url ?? '/', 'http://127.0.0.1')
            const body = await readBody(req)
            if (parsed.pathname === '/file.torrent') {
                res.writeHead(200, { 'content-type': 'application/x-bittorrent' })
                res.end(torrentBuffer)
                return
            }
            if (parsed.pathname === '/api/v2/auth/login') {
                loginCount++
                const text = body.toString('utf8')
                if (!text.includes('username=user') || !text.includes('password=pass')) {
                    res.writeHead(200)
                    res.end('Fails.')
                    return
                }
                res.writeHead(200, { 'set-cookie': 'SID=test-session; Path=/', 'content-type': 'text/plain' })
                res.end('Ok.')
                return
            }
            if (!parsed.pathname.startsWith('/api/v2/')) {
                res.writeHead(404)
                res.end()
                return
            }
            const cookieHeader = String(req.headers.cookie ?? '')
            if (!cookieHeader.includes('SID=test-session')) {
                res.writeHead(403)
                res.end()
                return
            }
            if (expireRequests > 0) {
                expireRequests--
                res.writeHead(403)
                res.end()
                return
            }
            if (parsed.pathname === '/api/v2/torrents/add') {
                const contentType = String(req.headers['content-type'] ?? '')
                if (contentType.startsWith('multipart/form-data')) {
                    addTorrentCount++
                    addTorrentBody = body
                } else {
                    addMagnetCount++
                }
                res.writeHead(200, { 'content-type': 'text/plain' })
                res.end(addResponseText)
                return
            }
            if (parsed.pathname === '/api/v2/sync/maindata') {
                res.writeHead(200, { 'content-type': 'application/json' })
                res.end(JSON.stringify({ server_state: { free_space_on_disk: freeSpace } }))
                return
            }
            if (parsed.pathname === '/api/v2/torrents/info') {
                const hash = parsed.searchParams.get('hashes') ?? ''
                const call = (torrentCallCounts.get(hash) ?? 0) + 1
                torrentCallCounts.set(hash, call)
                const info = hash ? torrentLookup(hash, call) : null
                res.writeHead(200, { 'content-type': 'application/json' })
                res.end(JSON.stringify(info ? [info] : []))
                return
            }
            if (parsed.pathname === '/api/v2/torrents/delete') {
                const params = new URLSearchParams(body.toString('utf8'))
                const hash = params.get('hashes') ?? ''
                removedHashes.push(hash)
                if (hash === 'managed'.padEnd(40, '0')) {
                    freeSpace += 5000
                }
                res.writeHead(200, { 'content-type': 'text/plain' })
                res.end('Ok.')
                return
            }
            res.writeHead(404)
            res.end()
        })()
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

const ENV_KEYS = ['SSRF_ALLOW_PRIVATE_NETWORK'] as const
let savedEnv: Record<string, string | undefined> = {}

describe('bitTorrent Hook 执行器', () => {
    let ds: DataSource

    beforeEach(async () => {
        savedEnv = {}
        for (const key of ENV_KEYS) {
            savedEnv[key] = process.env[key]
        }
        process.env.SSRF_ALLOW_PRIVATE_NETWORK = 'true'
        loginCount = 0
        addMagnetCount = 0
        addTorrentCount = 0
        addTorrentBody = Buffer.alloc(0)
        removedHashes = []
        freeSpace = 10 * 1024 * 1024
        torrentLookup = () => null
        torrentCallCounts = new Map()
        addResponseText = 'Ok.'
        expireRequests = 0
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
        for (const key of ENV_KEYS) {
            const value = savedEnv[key]
            if (value === undefined) {
                delete process.env[key]
            } else {
                process.env[key] = value
            }
        }
    })

    function config(overrides: Partial<BitTorrentHookConfig> = {}): BitTorrentHookConfig {
        return {
            type: 'qBittorrent',
            baseUrl,
            username: 'user',
            password: 'pass',
            downloadPath: '/downloads',
            autoRemove: false,
            ...overrides,
        }
    }

    function article(url: string, overrides: Partial<Article> = {}): Article {
        return {
            id: `article-${Math.random()}`,
            userId: 'user-1',
            guid: `guid-${Math.random()}`,
            title: 'BT 文章',
            enclosureUrl: url,
            enclosureType: 'application/x-bittorrent',
            ...overrides,
        } as Article
    }

    it('magnet 已知大小直接添加并写入 Resource/文章 enclosureLength', async () => {
        const hash = 'a'.repeat(40)
        const url = `magnet:?xt=urn:btih:${hash}&dn=${encodeURIComponent('测试资源')}&xl=1234`
        const art = article(url)
        const result = await executeBitTorrentHook({
            config: config(),
            articles: [art],
            userId: 'user-1',
            dataSource: ds,
        })
        expect(result).toEqual({ total: 1, success: 1, skipped: 0, failed: 0 })
        expect(loginCount).toBe(1)
        expect(addMagnetCount).toBe(1)
        const resource = await ds.getRepository(Resource).findOneByOrFail({ userId: 'user-1', hash })
        expect(resource).toMatchObject({ status: 'success', size: 1234, name: '测试资源', type: 'application/x-bittorrent' })
        expect(art.enclosureLength).toBe(1234)
    })

    it('http 种子下载解析 infoHash 并 addTorrent', async () => {
        const art = article(`${baseUrl}/file.torrent`)
        const result = await executeBitTorrentHook({
            config: config(),
            articles: [art],
            userId: 'user-1',
            dataSource: ds,
        })
        expect(result.success).toBe(1)
        expect(addTorrentCount).toBe(1)
        expect(addTorrentBody.toString('utf8')).toContain('HTTP 种子')
        const resource = await ds.getRepository(Resource).findOneByOrFail({ userId: 'user-1' })
        expect(resource.hash).toBe(torrentHash)
        expect(resource.size).toBe(4096)
        expect(resource.name).toBe('HTTP 种子')
        expect(art.enclosureLength).toBe(4096)
    })

    it('超过 maxSize 标记 skip 且不添加种子', async () => {
        const hash = 'b'.repeat(40)
        const art = article(`magnet:?xt=urn:btih:${hash}&dn=big&xl=500`)
        const result = await executeBitTorrentHook({
            config: config({ maxSize: '100' }),
            articles: [art],
            userId: 'user-1',
            dataSource: ds,
        })
        expect(result.skipped).toBe(1)
        expect(addMagnetCount).toBe(0)
        const resource = await ds.getRepository(Resource).findOneByOrFail({ userId: 'user-1', hash })
        expect(resource.status).toBe('skip')
    })

    it('磁盘不足默认跳过；autoRemove 仅清理当前用户受管种子', async () => {
        freeSpace = 100
        const hash = 'd'.repeat(40)
        const low = await executeBitTorrentHook({
            config: config({ minDiskSize: '1000' }),
            articles: [article(`magnet:?xt=urn:btih:${hash}&xl=100`)],
            userId: 'user-1',
            dataSource: ds,
        })
        expect(low.skipped).toBe(1)
        expect(addMagnetCount).toBe(0)

        const managedHash = 'managed'.padEnd(40, '0')
        await ds.getRepository(Resource).save(ds.getRepository(Resource).create({
            userId: 'user-1',
            url: `magnet:?xt=urn:btih:${managedHash}`,
            name: '受管种子',
            path: '',
            type: 'application/x-bittorrent',
            size: 5000,
            hash: managedHash,
            status: 'success',
        }))
        // 其他用户同 hash 成功资源：共享 qBittorrent 实例下不得自动清理
        const sharedHash = 'shared'.padEnd(40, '0')
        await ds.getRepository(Resource).save(ds.getRepository(Resource).create({
            userId: 'user-2',
            url: `magnet:?xt=urn:btih:${sharedHash}`,
            name: '他人共享种子',
            path: '',
            type: 'application/x-bittorrent',
            size: 6000,
            hash: sharedHash,
            status: 'success',
        }))
        await ds.getRepository(Resource).save(ds.getRepository(Resource).create({
            userId: 'user-1',
            url: `magnet:?xt=urn:btih:${sharedHash}`,
            name: '本人同名种子',
            path: '',
            type: 'application/x-bittorrent',
            size: 6000,
            hash: sharedHash,
            status: 'success',
        }))
        torrentLookup = (lookupHash) => lookupHash === managedHash || lookupHash === sharedHash
            ? { hash: lookupHash, name: '受管种子', total_size: 5000, state: 'seeding' }
            : null
        freeSpace = 100
        const auto = await executeBitTorrentHook({
            config: config({ minDiskSize: '1000', autoRemove: true }),
            articles: [article(`magnet:?xt=urn:btih:${'e'.repeat(40)}&xl=100`)],
            userId: 'user-1',
            dataSource: ds,
        })
        expect(auto.success).toBe(1)
        expect(removedHashes).toEqual([managedHash])
        expect(addMagnetCount).toBe(1)
        const managed = await ds.getRepository(Resource).findOneByOrFail({ userId: 'user-1', hash: managedHash })
        expect(managed.status).toBe('skip')
        expect(managed.path).toBe('')
    })

    it('add 返回 200 Fails. 时标记 fail；会话过期 403 自动重登后重试成功', async () => {
        addResponseText = 'Fails.'
        const hash = '9'.repeat(40)
        const failed = await executeBitTorrentHook({
            config: config(),
            articles: [article(`magnet:?xt=urn:btih:${hash}&dn=fail&xl=100`)],
            userId: 'user-1',
            dataSource: ds,
        })
        expect(failed).toEqual({ total: 1, success: 0, skipped: 0, failed: 1 })
        const failedResource = await ds.getRepository(Resource).findOneByOrFail({ userId: 'user-1', hash })
        expect(failedResource.status).toBe('fail')

        addResponseText = 'Ok.'
        expireRequests = 1
        const loginBefore = loginCount
        const hash2 = '8'.repeat(40)
        const retried = await executeBitTorrentHook({
            config: config(),
            articles: [article(`magnet:?xt=urn:btih:${hash2}&dn=ok&xl=100`)],
            userId: 'user-1',
            dataSource: ds,
        })
        expect(retried).toEqual({ total: 1, success: 1, skipped: 0, failed: 0 })
        expect(loginCount).toBeGreaterThan(loginBefore + 1)
    })

    it('体积未知轮询耗尽时标记 fail 并计入失败', async () => {
        const hash = '7'.repeat(40)
        torrentLookup = () => null
        const art = article(`magnet:?xt=urn:btih:${hash}&dn=unknown`, { enclosureLength: 0 })
        const result = await executeBitTorrentHook({
            config: config(),
            articles: [art],
            userId: 'user-1',
            dataSource: ds,
            pollOptions: { maxRetries: 1, initialInterval: 1, maxInterval: 100 },
        })
        expect(result).toEqual({ total: 1, success: 0, skipped: 0, failed: 1 })
        const resource = await ds.getRepository(Resource).findOneByOrFail({ userId: 'user-1', hash })
        expect(resource.status).toBe('fail')
    })

    it('体积未知时轮询 getTorrent 更新大小/状态与文章 enclosureLength', async () => {
        const hash = 'f'.repeat(40)
        torrentLookup = (_hash, call) => call === 1
            ? { hash, name: '待解析', total_size: 0, state: 'checking' }
            : { hash, name: '已解析', total_size: 1234, state: 'downloading' }
        const art = article(`magnet:?xt=urn:btih:${hash}&dn=待解析`, { enclosureLength: 0 })
        const result = await executeBitTorrentHook({
            config: config(),
            articles: [art],
            userId: 'user-1',
            dataSource: ds,
            pollOptions: { maxRetries: 3, initialInterval: 1, maxInterval: 100 },
        })
        expect(result.success).toBe(1)
        const resource = await ds.getRepository(Resource).findOneByOrFail({ userId: 'user-1', hash })
        expect(resource).toMatchObject({ size: 1234, name: '已解析', status: 'success' })
        expect(art.enclosureLength).toBe(1234)
    })

    it('按 hash 去重、忽略非 BT 附件、拒绝不安全 baseUrl', async () => {
        const hash = '1'.repeat(40)
        await ds.getRepository(Resource).save(ds.getRepository(Resource).create({
            userId: 'user-1',
            url: `magnet:?xt=urn:btih:${hash}`,
            name: 'existing',
            path: '',
            type: 'application/x-bittorrent',
            size: 10,
            hash,
            status: 'success',
        }))
        const dup = await executeBitTorrentHook({
            config: config(),
            articles: [article(`magnet:?xt=urn:btih:${hash}`)],
            userId: 'user-1',
            dataSource: ds,
        })
        expect(dup).toEqual({ total: 1, success: 0, skipped: 1, failed: 0 })
        expect(addMagnetCount).toBe(0)

        const nonBt = await executeBitTorrentHook({
            config: config(),
            articles: [article('https://example.com/a.png', { enclosureUrl: 'https://example.com/a.png', enclosureType: 'image/png' })],
            userId: 'user-1',
            dataSource: ds,
        })
        expect(nonBt.total).toBe(0)

        const blocked = await executeBitTorrentHook({
            config: config({ baseUrl: 'http://169.254.169.254:8080' }),
            articles: [article(`magnet:?xt=urn:btih:${'2'.repeat(40)}&xl=10`)],
            userId: 'user-1',
            dataSource: ds,
        })
        expect(blocked.failed).toBe(1)
    })
})
