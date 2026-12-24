import { mkdtemp, writeFile, rm, access } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DataSource } from 'typeorm'
import {
    ResourceService,
    resolveResourceDownloadPath,
    resolveResourceMaxFileSize,
    resolveResourceSaveDays,
} from './resource.service'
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
const ENV_KEYS = ['RESOURCE_DOWNLOAD_PATH', 'RESOURCE_SAVE_DAYS', 'RESOURCE_MAX_FILE_SIZE'] as const
let savedEnv: Record<string, string | undefined> = {}

async function exists(filePath: string): Promise<boolean> {
    try {
        await access(filePath)
        return true
    } catch {
        return false
    }
}

describe('ResourceService', () => {
    let ds: DataSource
    let service: ResourceService
    let tempDir: string

    beforeEach(async () => {
        savedEnv = {}
        for (const key of ENV_KEYS) {
            savedEnv[key] = process.env[key]
        }
        tempDir = await mkdtemp(path.join(tmpdir(), 'rss-impact-resource-'))
        process.env.RESOURCE_DOWNLOAD_PATH = tempDir
        ds = new DataSource({
            type: 'better-sqlite3',
            database: ':memory:',
            namingStrategy: new SnakeCaseNamingStrategy(),
            synchronize: true,
            entities: ENTITIES,
        })
        await ds.initialize()
        service = new ResourceService(ds)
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
        await rm(tempDir, { recursive: true, force: true })
    })

    async function createResource(overrides: Partial<Resource>): Promise<Resource> {
        const repo = ds.getRepository(Resource)
        return repo.save(repo.create({
            userId: 'user-1',
            url: 'https://example.com/file.bin',
            name: 'file.bin',
            path: path.join(tempDir, 'file.bin'),
            type: 'application/octet-stream',
            size: 1024,
            hash: 'hash-1',
            status: 'success',
            ...overrides,
        }))
    }

    it('配置解析：下载目录/保留天数/最大文件大小（0 禁用，非法回退默认）', () => {
        expect(resolveResourceDownloadPath({})).toBe(path.resolve('./data/download'))
        expect(resolveResourceDownloadPath({ RESOURCE_DOWNLOAD_PATH: '/tmp/x' })).toBe(path.resolve('/tmp/x'))
        expect(resolveResourceSaveDays({})).toBe(30)
        expect(resolveResourceSaveDays({ RESOURCE_SAVE_DAYS: '7' })).toBe(7)
        expect(resolveResourceMaxFileSize({})).toBe(500 * 1024 * 1024)
        expect(resolveResourceMaxFileSize({ RESOURCE_MAX_FILE_SIZE: '0' })).toBe(0)
        expect(resolveResourceMaxFileSize({ RESOURCE_MAX_FILE_SIZE: '2 MiB' })).toBe(2 * 1024 * 1024)
        expect(resolveResourceMaxFileSize({ RESOURCE_MAX_FILE_SIZE: 'bad' })).toBe(500 * 1024 * 1024)
    })

    it('列表过滤/分页/派生 sizeFormat 且不暴露 path；详情用户隔离', async () => {
        await createResource({ userId: 'user-1', name: 'alpha.png', url: 'https://example.com/a.png', type: 'image/png', hash: 'h1', size: 2048 })
        await createResource({ userId: 'user-1', name: 'beta.zip', url: 'https://example.com/b.zip', type: 'application/zip', hash: 'h2', status: 'fail', size: 0 })
        await createResource({ userId: 'user-2', name: 'other.png', url: 'https://example.com/c.png', hash: 'h3' })

        const all = await service.listByUser('user-1', { page: 1, limit: 1 })
        expect(all.total).toBe(2)
        expect(all.items).toHaveLength(1)
        expect(all.totalPages).toBe(2)
        expect(all.items[0]).not.toHaveProperty('path')
        const allItems = await service.listByUser('user-1', { page: 1, limit: 20 })
        const alpha = allItems.items.find((item) => item.name === 'alpha.png')
        expect(alpha?.sizeFormat).toContain('KiB')

        const byStatus = await service.listByUser('user-1', { page: 1, limit: 20, status: 'fail' })
        expect(byStatus.total).toBe(1)
        expect(byStatus.items[0]!.name).toBe('beta.zip')

        const byType = await service.listByUser('user-1', { page: 1, limit: 20, type: 'image/png' })
        expect(byType.total).toBe(1)
        expect(byType.items[0]!.hash).toBe('h1')

        const byHash = await service.listByUser('user-2', { page: 1, limit: 20, hash: 'h3' })
        expect(byHash.total).toBe(1)

        const byKeyword = await service.listByUser('user-1', { page: 1, limit: 20, keyword: 'alpha' })
        expect(byKeyword.total).toBe(1)

        const user2Item = (await service.listByUser('user-2', { page: 1, limit: 20 })).items[0]!
        expect(await service.getForUser('user-1', user2Item.id)).toBeNull()
        expect(await service.getForUser('user-2', user2Item.id)).not.toBeNull()
    })

    it('删除记录与引用保护：共享文件仅最后引用删除时清理，数据库/越界文件不删', async () => {
        const file = path.join(tempDir, 'shared.bin')
        await writeFile(file, 'data')
        const first = await createResource({ userId: 'user-1', url: 'https://example.com/shared', path: file, hash: 'h1' })
        const second = await createResource({ userId: 'user-2', url: 'https://example.com/shared', path: file, hash: 'h1' })

        // 非成功历史记录不应阻止成功资源删除后的文件清理
        await createResource({ userId: 'user-3', url: 'https://example.com/shared', path: file, hash: 'h1', status: 'fail' })

        const deletedFirst = await service.deleteForUser('user-1', first.id)
        expect(deletedFirst.fileRemoved).toBe(false)
        expect(await exists(file)).toBe(true)

        const deletedSecond = await service.deleteForUser('user-2', second.id)
        expect(deletedSecond.fileRemoved).toBe(true)
        expect(await exists(file)).toBe(false)

        // 路径越界/数据库文件不删除
        const outside = await createResource({ userId: 'user-1', url: 'https://example.com/out', path: path.join(tmpdir(), 'outside.txt'), hash: 'h2' })
        expect((await service.deleteForUser('user-1', outside.id)).fileRemoved).toBe(false)
        const dbFile = path.join(tempDir, 'test.db')
        await writeFile(dbFile, 'db')
        const dbResource = await createResource({ userId: 'user-1', url: 'https://example.com/db', path: dbFile, hash: 'h3' })
        expect((await service.deleteForUser('user-1', dbResource.id)).fileRemoved).toBe(false)
        expect(await exists(dbFile)).toBe(true)
    })

    it('清理过期资源与孤儿文件，排除数据库/越界/仍被引用文件，重复执行幂等', async () => {
        const now = new Date('2026-12-22T04:00:00.000Z')
        const oldFile = path.join(tempDir, 'old.bin')
        const keptFile = path.join(tempDir, 'kept.bin')
        const orphanFile = path.join(tempDir, 'orphan.bin')
        const dbFile = path.join(tempDir, 'keep.db')
        await writeFile(oldFile, 'old')
        await writeFile(keptFile, 'kept')
        await writeFile(orphanFile, 'orphan')
        await writeFile(dbFile, 'sqlite')
        const oldDate = new Date(now.getTime() - 40 * 24 * 60 * 60 * 1000)
        const repo = ds.getRepository(Resource)
        const old = await repo.save(repo.create({
            userId: 'user-1', url: 'https://example.com/old', name: 'old', path: oldFile, hash: 'old', status: 'success',
        }))
        await repo.update(old.id, { createdAt: oldDate })
        await repo.save(repo.create({
            userId: 'user-1', url: 'https://example.com/kept', name: 'kept', path: keptFile, hash: 'kept', status: 'success',
        }))

        const result = await service.cleanupResources(now)
        expect(result.resourceSaveDays).toBe(30)
        expect(result.deletedResources).toBe(1)
        expect(await repo.findOneBy({ id: old.id })).toBeNull()
        expect(await exists(oldFile)).toBe(false)
        expect(await exists(keptFile)).toBe(true)
        expect(await exists(orphanFile)).toBe(false)
        expect(await exists(dbFile)).toBe(true)

        const second = await service.cleanupResources(now)
        expect(second.deletedResources).toBe(0)
        expect(second.removedFiles).toBe(0)
    })
})
