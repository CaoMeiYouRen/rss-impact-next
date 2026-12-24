/**
 * 资源管理服务（列表/详情/删除/保留清理/文件引用保护）
 */
import path from 'node:path'
import fs from 'fs-extra'
import { LessThan, Like, type DataSource, type FindOptionsWhere } from 'typeorm'
import { getDataSource } from '@/server/database'
import { Resource } from '@/server/entities/resource.entity'
import { Errors } from '@/server/utils/errors'
import { formatDataSize, parseDataSize } from '@/lib/utils/bytes'
import { logger } from '@/server/utils/logger'
import { sanitizeLogText } from '@/server/utils/log-sanitize'

export interface ResourceListQuery {
    page: number
    limit: number
    status?: string
    type?: string
    hash?: string
    keyword?: string
}

export interface ResourceApiItem {
    id: string
    userId: string
    url: string
    name: string | null
    type: string | null
    size: number | null
    sizeFormat: string | null
    hash: string
    status: string
    createdAt: Date
    updatedAt: Date
}

export interface ResourceCleanupResult {
    resourceSaveDays: number
    cutoff: string
    deletedResources: number
    removedFiles: number
    skippedFiles: number
}

const DEFAULT_RESOURCE_SAVE_DAYS = 30
const DEFAULT_RESOURCE_MAX_FILE_SIZE = 500 * 1024 * 1024

export function resolveResourceDownloadPath(env: NodeJS.ProcessEnv = process.env): string {
    const configured = env.RESOURCE_DOWNLOAD_PATH?.trim()
    return path.resolve(configured && configured.length > 0 ? configured : './data/download')
}

export function resolveResourceSaveDays(env: NodeJS.ProcessEnv = process.env): number {
    const value = Number(env.RESOURCE_SAVE_DAYS)
    return Number.isFinite(value) && value > 0 ? Math.trunc(value) : DEFAULT_RESOURCE_SAVE_DAYS
}

/** 单文件下载大小上限（字节）；0 表示禁用，未配置默认 500 MiB，非法值回退默认 */
export function resolveResourceMaxFileSize(env: NodeJS.ProcessEnv = process.env): number {
    const raw = env.RESOURCE_MAX_FILE_SIZE?.trim()
    if (!raw) {
        return DEFAULT_RESOURCE_MAX_FILE_SIZE
    }
    if (raw === '0') {
        return 0
    }
    const parsed = parseDataSize(raw)
    if (!Number.isFinite(parsed) || parsed < 0) {
        return DEFAULT_RESOURCE_MAX_FILE_SIZE
    }
    return Math.trunc(parsed)
}

export function serializeResource(resource: Resource): ResourceApiItem {
    return {
        id: resource.id,
        userId: resource.userId,
        url: resource.url,
        name: resource.name ?? null,
        type: resource.type ?? null,
        size: resource.size ?? null,
        sizeFormat: typeof resource.size === 'number' && resource.size >= 0 ? formatDataSize(resource.size) : null,
        hash: resource.hash,
        status: resource.status,
        createdAt: resource.createdAt,
        updatedAt: resource.updatedAt,
    }
}

export class ResourceService {
    constructor(private readonly dataSource?: DataSource) {}

    private async getSource(): Promise<DataSource> {
        return this.dataSource ?? getDataSource()
    }

    /** 判断路径是否位于下载目录内且非数据库文件 */
    private isSafeManagedPath(filePath: string | null | undefined): filePath is string {
        if (!filePath) {
            return false
        }
        const dir = resolveResourceDownloadPath()
        const resolved = path.resolve(filePath)
        const relative = path.relative(dir, resolved)
        if (relative.startsWith('..') || path.isAbsolute(relative)) {
            return false
        }
        return !/\.(sqlite\d?|db)(-wal|-shm)?$/i.test(resolved)
    }

    /** 安全清理物理文件（越界/数据库文件跳过；不存在忽略） */
    async removeFileIfUnreferenced(resource: Pick<Resource, 'path' | 'url' | 'id'>): Promise<boolean> {
        if (!this.isSafeManagedPath(resource.path)) {
            return false
        }
        const repository = (await this.getSource()).getRepository(Resource)
        // 仅成功资源保护共享文件；fail/skip 历史记录不阻止孤儿文件清理
        const where: FindOptionsWhere<Resource>[] = [{ path: resource.path, status: 'success' }]
        if (resource.url) {
            where.push({ url: resource.url, status: 'success' })
        }
        const remaining = await repository.count({ where })
        if (remaining > 0) {
            return false
        }
        if (!(await fs.pathExists(resource.path))) {
            return false
        }
        try {
            await fs.remove(resource.path)
            return true
        } catch (error) {
            logger.warn(`资源文件清理失败（${sanitizeLogText(resource.path, 200)}）: ${sanitizeLogText(error, 200)}`)
            return false
        }
    }

    async listByUser(userId: string, query: ResourceListQuery): Promise<{
        items: ResourceApiItem[]
        total: number
        page: number
        limit: number
        totalPages: number
    }> {
        const repository = (await this.getSource()).getRepository(Resource)
        const where: FindOptionsWhere<Resource> = { userId }
        if (query.status) {
            where.status = query.status as Resource['status']
        }
        if (query.type) {
            where.type = query.type
        }
        if (query.hash) {
            where.hash = query.hash
        }
        if (query.keyword) {
            const pattern = Like(`%${query.keyword}%`)
            const keywordWhere: FindOptionsWhere<Resource>[] = [
                { ...where, name: pattern },
                { ...where, url: pattern },
            ]
            const [items, total] = await repository.findAndCount({
                where: keywordWhere,
                order: { createdAt: 'DESC', id: 'DESC' },
                skip: (query.page - 1) * query.limit,
                take: query.limit,
            })
            return {
                items: items.map(serializeResource),
                total,
                page: query.page,
                limit: query.limit,
                totalPages: Math.ceil(total / query.limit),
            }
        }
        const [items, total] = await repository.findAndCount({
            where,
            order: { createdAt: 'DESC', id: 'DESC' },
            skip: (query.page - 1) * query.limit,
            take: query.limit,
        })
        return {
            items: items.map(serializeResource),
            total,
            page: query.page,
            limit: query.limit,
            totalPages: Math.ceil(total / query.limit),
        }
    }

    async getForUser(userId: string, id: string): Promise<ResourceApiItem | null> {
        const repository = (await this.getSource()).getRepository(Resource)
        const resource = await repository.findOneBy({ id, userId })
        return resource ? serializeResource(resource) : null
    }

    async deleteForUser(userId: string, id: string): Promise<{ id: string, fileRemoved: boolean }> {
        const repository = (await this.getSource()).getRepository(Resource)
        const resource = await repository.findOneBy({ id, userId })
        if (!resource) {
            throw Errors.notFound('资源')
        }
        await repository.delete(resource.id)
        const fileRemoved = await this.removeFileIfUnreferenced(resource)
        return { id: resource.id, fileRemoved }
    }

    /** 清理过期资源记录与下载目录孤儿文件（排除数据库文件、路径越界与仍被引用文件） */
    async cleanupResources(now: Date = new Date()): Promise<ResourceCleanupResult> {
        const resourceSaveDays = resolveResourceSaveDays()
        const cutoffDate = new Date(now.getTime() - resourceSaveDays * 24 * 60 * 60 * 1000)
        const dataSource = await this.getSource()
        const repository = dataSource.getRepository(Resource)
        const expired = await repository.find({ where: { createdAt: LessThan(cutoffDate) } })
        const deleted = await repository.delete({ createdAt: LessThan(cutoffDate) })
        let removedFiles = 0
        let skippedFiles = 0
        for (const resource of expired) {
            if (await this.removeFileIfUnreferenced(resource)) {
                removedFiles++
            } else if (resource.path) {
                skippedFiles++
            }
        }
        const dir = resolveResourceDownloadPath()
        if (await fs.pathExists(dir)) {
            const entries = await fs.readdir(dir, { withFileTypes: true })
            for (const entry of entries) {
                if (!entry.isFile()) {
                    continue
                }
                const fullPath = path.resolve(dir, entry.name)
                if (!this.isSafeManagedPath(fullPath)) {
                    skippedFiles++
                    continue
                }
                const referenced = await repository.count({ where: { path: fullPath, status: 'success' } })
                if (referenced > 0) {
                    continue
                }
                try {
                    await fs.remove(fullPath)
                    removedFiles++
                } catch (error) {
                    skippedFiles++
                    logger.warn(`孤儿资源文件清理失败（${sanitizeLogText(fullPath, 200)}）: ${sanitizeLogText(error, 200)}`)
                }
            }
        }
        return {
            resourceSaveDays,
            cutoff: cutoffDate.toISOString(),
            deletedResources: deleted.affected ?? 0,
            removedFiles,
            skippedFiles,
        }
    }
}
