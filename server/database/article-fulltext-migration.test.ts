import { describe, expect, it } from 'vitest'
import { DataSource, type QueryRunner } from 'typeorm'
import { SnakeCaseNamingStrategy } from '@/server/database/naming-strategy'
import { InitialSchema1786791415173 } from '@/server/migrations/1786791415173-InitialSchema'
import { AddHookCustomQuerySchema1797907200000 } from '@/server/migrations/1797907200000-AddHookCustomQuerySchema'
import { AddVerificationTable1797993600000 } from '@/server/migrations/1797993600000-AddVerificationTable'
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
import { Verification } from '@/server/entities/verification.entity'

const ENTITIES = [Category, Feed, Article, ProxyConfig, Hook, HookLog, CustomQuery, Resource, DailyCount, Verification]
const MIGRATIONS = [
    InitialSchema1786791415173,
    AddHookCustomQuerySchema1797907200000,
    AddVerificationTable1797993600000,
    AddArticleFullTextFields1800000000000,
]

function createMockQueryRunner(type: string) {
    const queries: string[] = []
    const runner = {
        dataSource: { options: { type } },
        query: (sql: string) => {
            queries.push(sql)
            return Promise.resolve()
        },
    }
    return { queryRunner: runner as unknown as QueryRunner, queries }
}

describe('AddArticleFullTextFields 迁移', () => {
    it('SQLite 迁移列出全文状态列、旧数据默认 skipped 并可回滚再应用', async () => {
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
        const executed = await ds.runMigrations()
        expect(executed.map((item) => item.name)).toEqual(MIGRATIONS.map((item) => item.name))

        // 模拟旧数据：不提供新增列，由 DB 默认值兼容
        await ds.query(
            'INSERT INTO "article" ("id", "created_at", "updated_at", "user_id", "guid", "title", "is_read") VALUES (?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, ?, ?, ?, 0)',
            ['legacy-article', 'user-1', 'legacy-guid', '旧文章'],
        )
        const legacy = await ds.getRepository(Article).findOneByOrFail({ id: 'legacy-article' })
        expect(legacy.fullTextStatus).toBe('skipped')
        expect(legacy.fullTextSource).toBeNull()
        expect(legacy.fullTextScore).toBeNull()

        const saved = await ds.getRepository(Article).save(ds.getRepository(Article).create({
            userId: 'user-1',
            guid: 'new-article',
            title: '新文章',
            fullTextStatus: 'fetched',
            fullTextSource: 'static',
            fullTextScore: 82.5,
        }))
        const loaded = await ds.getRepository(Article).findOneByOrFail({ id: saved.id })
        expect(loaded.fullTextStatus).toBe('fetched')
        expect(loaded.fullTextSource).toBe('static')
        expect(loaded.fullTextScore).toBeCloseTo(82.5)

        const secondRun = await ds.runMigrations()
        expect(secondRun).toHaveLength(0)

        await ds.undoLastMigration()
        const columnsAfterUndo = await ds.query<{ name: string }[]>('PRAGMA table_info("article")')
        const namesAfterUndo = columnsAfterUndo.map((column) => column.name)
        expect(namesAfterUndo).not.toContain('full_text_status')
        expect(namesAfterUndo).not.toContain('full_text_source')
        expect(namesAfterUndo).not.toContain('full_text_score')

        const rerun = await ds.runMigrations()
        expect(rerun.map((item) => item.name)).toEqual(['AddArticleFullTextFields1800000000000'])
        const columnsAfterRerun = await ds.query<{ name: string }[]>('PRAGMA table_info("article")')
        expect(columnsAfterRerun.map((column) => column.name)).toEqual(expect.arrayContaining([
            'full_text_status',
            'full_text_source',
            'full_text_score',
        ]))
        const legacyAfterRerun = await ds.getRepository(Article).findOneByOrFail({ id: 'legacy-article' })
        expect(legacyAfterRerun.fullTextStatus).toBe('skipped')
        expect(legacyAfterRerun.fullTextSource).toBeNull()
        expect(legacyAfterRerun.fullTextScore).toBeNull()
        await ds.destroy()
    })

    it('PostgreSQL/MySQL 分支生成对应引号与列定义，可回滚', async () => {
        const migration = new AddArticleFullTextFields1800000000000()
        const pg = createMockQueryRunner('postgres')
        await migration.up(pg.queryRunner)
        expect(pg.queries).toEqual([
            'ALTER TABLE "article" ADD COLUMN "full_text_status" varchar(32) NOT NULL DEFAULT \'skipped\'',
            'ALTER TABLE "article" ADD COLUMN "full_text_source" varchar(32)',
            'ALTER TABLE "article" ADD COLUMN "full_text_score" float',
        ])
        await migration.down(pg.queryRunner)
        expect(pg.queries.slice(3)).toEqual([
            'ALTER TABLE "article" DROP COLUMN "full_text_score"',
            'ALTER TABLE "article" DROP COLUMN "full_text_source"',
            'ALTER TABLE "article" DROP COLUMN "full_text_status"',
        ])

        const mysql = createMockQueryRunner('mysql')
        await migration.up(mysql.queryRunner)
        const mysqlSql = mysql.queries.join('\n')
        expect(mysqlSql).toContain('ALTER TABLE `article` ADD COLUMN `full_text_status` varchar(32) NOT NULL DEFAULT \'skipped\'')
        expect(mysqlSql).toContain('ALTER TABLE `article` ADD COLUMN `full_text_source` varchar(32)')
        expect(mysqlSql).toContain('ALTER TABLE `article` ADD COLUMN `full_text_score` float')
        expect(mysqlSql).not.toContain('"')
        await migration.down(mysql.queryRunner)
        expect(mysql.queries.slice(3).join('\n')).toContain('ALTER TABLE `article` DROP COLUMN `full_text_status`')

        const sqlite = createMockQueryRunner('better-sqlite3')
        await migration.up(sqlite.queryRunner)
        expect(sqlite.queries[0]).toBe('ALTER TABLE "article" ADD COLUMN "full_text_status" varchar(32) NOT NULL DEFAULT \'skipped\'')
        expect(sqlite.queries.join('\n')).not.toContain('`')
    })
})
