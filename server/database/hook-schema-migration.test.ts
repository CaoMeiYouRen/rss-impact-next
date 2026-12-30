import { describe, expect, it } from 'vitest'
import { DataSource, type QueryRunner } from 'typeorm'
import { SnakeCaseNamingStrategy } from '@/server/database/naming-strategy'
import { InitialSchema1786791415173 } from '@/server/migrations/1786791415173-InitialSchema'
import { AddHookCustomQuerySchema1797907200000 } from '@/server/migrations/1797907200000-AddHookCustomQuerySchema'
import { AddArticleFullTextFields1800000000000 } from '@/server/migrations/1800000000000-AddArticleFullTextFields'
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
const MIGRATIONS = [InitialSchema1786791415173, AddHookCustomQuerySchema1797907200000, AddArticleFullTextFields1800000000000]

function createMockQueryRunner(type: string) {
    const queries: string[] = []
    const runner = {
        dataSource: { options: { type } },
        query: (sql: string) => {
            queries.push(sql)
            return Promise.resolve()
        },
    }
    return {
        queryRunner: runner as unknown as QueryRunner,
        queries,
    }
}

async function getSqliteTableNames(ds: DataSource): Promise<string[]> {
    const rows = await ds.query<{ name: string }[]>(
        'SELECT name FROM sqlite_master WHERE type = \'table\' AND name NOT LIKE \'sqlite_%\'',
    )
    return rows.map((row) => row.name)
}

describe('AddHookCustomQuerySchema 迁移', () => {
    it('SQLite 全量执行、重复执行幂等、实体可写入且可回滚再应用', async () => {
        const ds = new DataSource({
            type: 'better-sqlite3',
            database: ':memory:',
            namingStrategy: new SnakeCaseNamingStrategy(),
            entities: ENTITIES,
            migrations: MIGRATIONS,
            synchronize: false,
            migrationsRun: false,
        })
        await ds.initialize()

        const firstRun = await ds.runMigrations()
        expect(firstRun.map((item) => item.name)).toEqual([
            'InitialSchema1786791415173',
            'AddHookCustomQuerySchema1797907200000',
            'AddArticleFullTextFields1800000000000',
        ])

        const tables = await getSqliteTableNames(ds)
        expect(tables).toEqual(expect.arrayContaining([
            'hook',
            'hook_log',
            'custom_query',
            'resource',
            'daily_count',
            'feed_hooks',
            'category_custom_queries',
            'feed_custom_queries',
            'hook_log_articles',
        ]))

        const category = await ds.getRepository(Category).save(ds.getRepository(Category).create({
            userId: 'user-1',
            name: '技术',
        }))
        const feed = await ds.getRepository(Feed).save(ds.getRepository(Feed).create({
            userId: 'user-1',
            url: 'https://example.com/migration-feed.xml',
            title: '迁移验证',
            categoryId: category.id,
        }))
        const proxy = await ds.getRepository(ProxyConfig).save(ds.getRepository(ProxyConfig).create({
            userId: 'user-1',
            name: '代理',
            url: 'http://127.0.0.1:7890',
        }))
        const article = await ds.getRepository(Article).save(ds.getRepository(Article).create({
            userId: 'user-1',
            feedId: feed.id,
            guid: 'tag:example.com,2026:migration-1',
            title: '迁移文章',
        }))
        const hook = await ds.getRepository(Hook).save(ds.getRepository(Hook).create({
            userId: 'user-1',
            name: '迁移 Hook',
            type: 'webhook',
            config: { url: 'https://example.com/hook' },
            proxyConfigId: proxy.id,
            feeds: [feed],
        }))
        const hookLog = await ds.getRepository(HookLog).save(ds.getRepository(HookLog).create({
            userId: 'user-1',
            hookId: hook.id,
            feedId: feed.id,
            type: 'webhook',
            status: 'success',
            statusCode: 200,
            articles: [article],
        }))
        const customQuery = await ds.getRepository(CustomQuery).save(ds.getRepository(CustomQuery).create({
            userId: 'user-1',
            name: '迁移查询',
            scope: 'category',
            format: 'atom',
            filter: { title: '迁移' },
            categories: [category],
            feeds: [feed],
        }))
        await ds.getRepository(Resource).save(ds.getRepository(Resource).create({
            userId: 'user-1',
            url: 'https://example.com/file.png',
            name: 'file.png',
            hash: 'abc',
            status: 'success',
        }))
        await ds.getRepository(DailyCount).save(ds.getRepository(DailyCount).create({
            date: '2026-12-22',
        }))

        expect(customQuery.key).toMatch(/^custom-query-key:/)
        const loadedQuery = await ds.getRepository(CustomQuery).findOne({
            where: { id: customQuery.id },
            relations: { categories: true, feeds: true },
        })
        expect(loadedQuery?.categories?.map((item) => item.id)).toEqual([category.id])
        expect(loadedQuery?.feeds?.map((item) => item.id)).toEqual([feed.id])

        const loadedLog = await ds.getRepository(HookLog).findOne({
            where: { id: hookLog.id },
            relations: { hook: true, feed: true, articles: true },
        })
        expect(loadedLog?.hook?.id).toBe(hook.id)
        expect(loadedLog?.articles?.map((item) => item.id)).toEqual([article.id])

        const secondRun = await ds.runMigrations()
        expect(secondRun).toHaveLength(0)

        await ds.undoLastMigration()
        await ds.undoLastMigration()
        const tablesAfterUndo = await getSqliteTableNames(ds)
        expect(tablesAfterUndo).not.toContain('hook')
        expect(tablesAfterUndo).not.toContain('custom_query')
        expect(tablesAfterUndo).not.toContain('feed_hooks')
        expect(tablesAfterUndo).toContain('feed')

        const rerun = await ds.runMigrations()
        expect(rerun.map((item) => item.name)).toEqual([
            'AddHookCustomQuerySchema1797907200000',
            'AddArticleFullTextFields1800000000000',
        ])
        expect(await getSqliteTableNames(ds)).toContain('hook')

        await ds.destroy()
    })

    it('PostgreSQL 分支生成对应类型、默认值与索引', async () => {
        const migration = new AddHookCustomQuerySchema1797907200000()
        const { queryRunner, queries } = createMockQueryRunner('postgres')
        await migration.up(queryRunner)

        const sql = queries.join('\n')
        expect(sql).toContain('"created_at" timestamp NOT NULL DEFAULT (now())')
        expect(sql).toContain('"config" json NOT NULL DEFAULT (\'{}\')')
        expect(sql).toContain('"is_reversed" boolean NOT NULL DEFAULT (false)')
        expect(sql).toContain('"use_ai_summary" boolean NOT NULL DEFAULT (false)')
        expect(sql).toContain('CREATE UNIQUE INDEX "idx_custom_query_key" ON "custom_query" ("key")')
        expect(sql).toContain('CREATE TABLE "feed_hooks"')
        expect(sql).toContain('ON DELETE CASCADE')
        expect(sql).not.toContain('"is_reversed" boolean NOT NULL DEFAULT (0)')

        const downRunner = createMockQueryRunner('postgres')
        await migration.down(downRunner.queryRunner)
        const downSql = downRunner.queries
        expect(downSql).toHaveLength(9)
        expect(downSql.every((item) => item.startsWith('DROP TABLE IF EXISTS'))).toBe(true)
        expect(downSql).toEqual(expect.arrayContaining([
            'DROP TABLE IF EXISTS "hook"',
            'DROP TABLE IF EXISTS "hook_log_articles"',
            'DROP TABLE IF EXISTS "custom_query"',
        ]))
    })

    it('MySQL 分支使用反引号标识符与 0/1 布尔默认值', async () => {
        const migration = new AddHookCustomQuerySchema1797907200000()
        const { queryRunner, queries } = createMockQueryRunner('mysql')
        await migration.up(queryRunner)

        const sql = queries.join('\n')
        expect(sql).toContain('`created_at` timestamp NOT NULL DEFAULT (now())')
        expect(sql).toContain('`config` json NOT NULL DEFAULT (\'{}\')')
        expect(sql).toContain('`is_reversed` boolean NOT NULL DEFAULT 0')
        expect(sql).toContain('`use_ai_summary` boolean NOT NULL DEFAULT 0')
        expect(sql).toContain('CREATE UNIQUE INDEX `idx_custom_query_key` ON `custom_query` (`key`)')
        expect(sql).toContain('CREATE TABLE `feed_hooks`')
        expect(sql).toContain('ON DELETE CASCADE')
        expect(sql).not.toContain('"')
        expect(sql).not.toContain('DEFAULT (false)')
        expect(sql).not.toContain('DEFAULT (true)')

        const downRunner = createMockQueryRunner('mysql')
        await migration.down(downRunner.queryRunner)
        expect(downRunner.queries).toHaveLength(9)
        expect(downRunner.queries.every((item) => item.startsWith('DROP TABLE IF EXISTS `'))).toBe(true)
        expect(downRunner.queries.join('\n')).not.toContain('"')
        expect(downRunner.queries).toContain('DROP TABLE IF EXISTS `hook`')
    })

    it('InitialSchema MySQL 分支使用反引号、前缀索引且不执行临时表重建', async () => {
        const migration = new InitialSchema1786791415173()
        const { queryRunner, queries } = createMockQueryRunner('mysql')
        await migration.up(queryRunner)

        const sql = queries.join('\n')
        expect(sql).toContain('CREATE TABLE `user`')
        expect(sql).toContain('CREATE TABLE `article`')
        expect(sql).toContain('CREATE INDEX `IDX_8b50ee8dd27f84bebd722d64a7` ON `feed` (`url`(512))')
        expect(sql).toContain('CREATE INDEX `idx_article_guid` ON `article` (`guid`(512))')
        expect(sql).not.toContain('"')
        expect(sql).not.toContain('temporary_')

        const downRunner = createMockQueryRunner('mysql')
        await migration.down(downRunner.queryRunner)
        expect(downRunner.queries).toEqual(expect.arrayContaining([
            'DROP TABLE IF EXISTS `article`',
            'DROP TABLE IF EXISTS `user`',
        ]))
    })

    it('SQLite 分支使用 datetime 与 0/1 布尔默认值', async () => {
        const migration = new AddHookCustomQuerySchema1797907200000()
        const { queryRunner, queries } = createMockQueryRunner('better-sqlite3')
        await migration.up(queryRunner)

        const sql = queries.join('\n')
        expect(sql).toContain('"created_at" datetime NOT NULL DEFAULT (CURRENT_TIMESTAMP)')
        expect(sql).toContain('"is_reversed" boolean NOT NULL DEFAULT (0)')
        expect(sql).toContain('"use_ai_summary" boolean NOT NULL DEFAULT (0)')
        expect(sql).toContain('CREATE UNIQUE INDEX "idx_custom_query_key"')
        expect(sql).not.toContain('timestamp NOT NULL')
    })
})
