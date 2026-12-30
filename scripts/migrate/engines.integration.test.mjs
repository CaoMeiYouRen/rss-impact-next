/**
 * 可选真实容器集成验证（默认跳过，不在普通 CI/本地全量测试运行）。
 *
 * 复现步骤（示例）：
 *   docker run -d --rm --name rss-pg-3c -e POSTGRES_PASSWORD=pgpass -e POSTGRES_DB=rss_impact -p 127.0.0.1:55432:5432 postgres:16-alpine
 *   docker run -d --rm --name rss-mysql-3c -e MYSQL_ROOT_PASSWORD=mysqlpass -e MYSQL_DATABASE=rss_impact -p 127.0.0.1:53306:3306 mysql:8.4
 *   MIGRATION_ENGINE_SMOKE=1 pnpm exec vitest run scripts/migrate/engines.integration.test.mjs
 *
 * 覆盖：MySQL/PG 新版迁移 up + undo + re-run、SQLite→PG/MySQL、PG→MySQL、MySQL→PG、PG/MySQL 只读源→SQLite。
 */
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import Database from 'better-sqlite3'
import { DataSource } from 'typeorm'
import { afterAll, describe, expect, it } from 'vitest'
import { migrateLegacy } from './runner.mjs'
import { bundledMigrations } from '@/server/database/migrations'

const FIXTURE_DIR = path.resolve('tests/fixtures/legacy-db')
const enabled = process.env.MIGRATION_ENGINE_SMOKE === '1'

const engines = {
    postgres: {
        type: 'postgres',
        host: process.env.SMOKE_PG_HOST ?? '127.0.0.1',
        port: Number(process.env.SMOKE_PG_PORT ?? 55432),
        user: process.env.SMOKE_PG_USER ?? 'postgres',
        password: process.env.SMOKE_PG_PASSWORD ?? 'pgpass',
        database: process.env.SMOKE_PG_DATABASE ?? 'rss_impact',
        ssl: process.env.SMOKE_PG_SSL === 'true',
        sslInsecure: process.env.SMOKE_PG_SSL_INSECURE === 'true',
    },
    mysql: {
        type: 'mysql',
        host: process.env.SMOKE_MYSQL_HOST ?? '127.0.0.1',
        port: Number(process.env.SMOKE_MYSQL_PORT ?? 53306),
        user: process.env.SMOKE_MYSQL_USER ?? 'root',
        password: process.env.SMOKE_MYSQL_PASSWORD ?? 'mysqlpass',
        database: process.env.SMOKE_MYSQL_DATABASE ?? 'rss_impact',
        ssl: process.env.SMOKE_MYSQL_SSL !== 'false',
        sslInsecure: process.env.SMOKE_MYSQL_SSL_INSECURE !== 'false',
    },
}

function createLegacySqlite(file) {
    const db = new Database(file)
    db.exec(readFileSync(path.join(FIXTURE_DIR, 'legacy-schema.sql'), 'utf8'))
    db.exec(readFileSync(path.join(FIXTURE_DIR, 'legacy-data.sql'), 'utf8'))
    db.close()
}

async function createMigratedSqlite(file) {
    const ds = new DataSource({ type: 'better-sqlite3', database: file, migrations: bundledMigrations, migrationsRun: true, synchronize: false })
    await ds.initialize()
    await ds.destroy()
}

async function createDataSource(engine) {
    return new DataSource({
        type: engine.type,
        host: engine.host,
        port: engine.port,
        username: engine.user,
        password: engine.password,
        database: engine.database,
        ssl: engine.ssl ? { rejectUnauthorized: !engine.sslInsecure } : undefined,
        migrations: bundledMigrations,
        migrationsRun: false,
        synchronize: false,
    })
}

async function engineQuery(engine, sql, params = []) {
    if (engine.type === 'postgres') {
        const pg = await import('pg')
        const Client = pg.default?.Client ?? pg.Client
        const client = new Client({
            host: engine.host,
            port: engine.port,
            user: engine.user,
            password: engine.password,
            database: engine.database,
            ssl: engine.ssl ? { rejectUnauthorized: !engine.sslInsecure } : undefined,
        })
        await client.connect()
        try {
            const result = await client.query(sql, params)
            return result.rows
        } finally {
            await client.end()
        }
    }
    const { createConnection } = await import('mysql2/promise')
    const conn = await createConnection({
        host: engine.host,
        port: engine.port,
        user: engine.user,
        password: engine.password,
        database: engine.database,
        dateStrings: true,
        supportBigNumbers: true,
        bigNumberStrings: true,
        ssl: engine.ssl ? { rejectUnauthorized: !engine.sslInsecure } : undefined,
    })
    try {
        const [rows] = await conn.query(sql.replaceAll('"', '`'), params)
        return rows
    } finally {
        await conn.end()
    }
}

const dir = mkdtempSync(path.join(tmpdir(), 'rss-engine-smoke-'))
const sourceSqlite = path.join(dir, 'legacy.sqlite')
createLegacySqlite(sourceSqlite)

afterAll(() => {
    rmSync(dir, { recursive: true, force: true })
})

describe.runIf(enabled).each(Object.values(engines))('真实引擎验证 $type', (engine) => {
    it('新版迁移 up + undo + re-run（含 MySQL 回滚分支）', async () => {
        const ds = await createDataSource(engine)
        await ds.initialize()
        try {
            await ds.runMigrations()
            const applied = await engineQuery(engine, 'SELECT name FROM migrations ORDER BY id')
            expect(applied.length).toBeGreaterThanOrEqual(4)
            const columnsSql = engine.type === 'mysql'
                ? `SELECT column_name AS name FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'article' AND column_name IN ('full_text_status','full_text_source','full_text_score')`
                : `SELECT column_name AS name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'article' AND column_name IN ('full_text_status','full_text_source','full_text_score')`
            const columns = await engineQuery(engine, columnsSql)
            expect(columns.map((row) => row.name).sort()).toEqual(['full_text_score', 'full_text_source', 'full_text_status'])

            await ds.undoLastMigration()
            const columnsAfterUndo = await engineQuery(engine, columnsSql)
            expect(columnsAfterUndo).toEqual([])
            await ds.undoLastMigration()
            await ds.undoLastMigration()
            const tables = await engineQuery(
                engine,
                engine.type === 'mysql'
                    ? `SELECT table_name AS name FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name IN ('hook','custom_query','verification')`
                    : `SELECT table_name AS name FROM information_schema.tables WHERE table_schema = current_schema() AND table_name IN ('hook','custom_query','verification')`,
            )
            expect(tables).toEqual([])
            await ds.runMigrations()
            expect((await engineQuery(engine, columnsSql)).length).toBe(3)
        } finally {
            await ds.destroy()
        }
    })

    it('SQLite 源 → 引擎目标迁移并幂等重跑', async () => {
        const first = await migrateLegacy({
            source: sourceSqlite,
            targetType: engine.type,
            targetHost: engine.host,
            targetPort: engine.port,
            targetUser: engine.user,
            targetPassword: engine.password,
            targetDatabase: engine.database,
            targetSsl: engine.ssl,
            targetSslInsecure: engine.sslInsecure,
        })
        expect(first.errors).toEqual([])
        expect(first.ok).toBe(true)
        expect(first.tables.user.inserted).toBe(3)
        expect(first.tables.custom_query.inserted).toBe(4)
        const users = await engineQuery(engine, 'SELECT id, email, role FROM "user" ORDER BY id')
        expect(users.map((row) => ({ id: String(row.id), email: row.email, role: row.role }))).toEqual([
            { id: '1', email: 'admin@example.com', role: 'admin' },
            { id: '2', email: 'alice@example.com', role: 'user' },
            { id: '4', email: 'bob@example.com', role: 'user' },
        ])
        const second = await migrateLegacy({
            source: sourceSqlite,
            targetType: engine.type,
            targetHost: engine.host,
            targetPort: engine.port,
            targetUser: engine.user,
            targetPassword: engine.password,
            targetDatabase: engine.database,
            targetSsl: engine.ssl,
            targetSslInsecure: engine.sslInsecure,
        })
        expect(second.ok).toBe(true)
        expect(second.tables.user.inserted).toBe(0)
        expect(second.tables.user.skippedExisting).toBe(3)
    })

    it('引擎作为只读源库 → SQLite 目标', async () => {
        const legacyDb = `${engine.database}_legacy_src`
        if (engine.type === 'postgres') {
            const pg = await import('pg')
            const Client = pg.default?.Client ?? pg.Client
            const admin = new Client({ host: engine.host, port: engine.port, user: engine.user, password: engine.password, database: 'postgres' })
            await admin.connect()
            try {
                await admin.query(`DROP DATABASE IF EXISTS "${legacyDb}"`)
                await admin.query(`CREATE DATABASE "${legacyDb}"`)
            } finally {
                await admin.end()
            }
        } else {
            const { createConnection } = await import('mysql2/promise')
            const admin = await createConnection({ host: engine.host, port: engine.port, user: engine.user, password: engine.password, ssl: engine.ssl ? { rejectUnauthorized: !engine.sslInsecure } : undefined })
            try {
                await admin.query(`DROP DATABASE IF EXISTS \`${legacyDb}\``)
                await admin.query(`CREATE DATABASE \`${legacyDb}\``)
            } finally {
                await admin.end()
            }
        }
        const legacyEngine = { ...engine, database: legacyDb }
        const idType = engine.type === 'mysql' ? 'bigint' : 'integer'
        const boolDefault = engine.type === 'mysql' ? 'DEFAULT 0' : 'DEFAULT false'
        const legacySql = (sql) => engine.type === 'mysql' ? sql.replaceAll('"', '`') : sql
        await engineQuery(legacyEngine, legacySql(`CREATE TABLE "user" ("id" ${idType} PRIMARY KEY, "createdAt" timestamp NULL, "updatedAt" timestamp NULL, "username" varchar(128) NOT NULL, "password" varchar(128) NOT NULL, "email" varchar(128) NOT NULL, "emailVerified" boolean ${boolDefault}, "roles" varchar(256) NOT NULL, "auth0Id" varchar(128) NULL)`))
        await engineQuery(legacyEngine, legacySql(`CREATE TABLE "category" ("id" ${idType} PRIMARY KEY, "createdAt" timestamp NULL, "updatedAt" timestamp NULL, "userId" ${idType}, "name" varchar(256) NOT NULL, "description" varchar(4096) NULL)`))
        await engineQuery(legacyEngine, legacySql('INSERT INTO "user" ("id", "createdAt", "updatedAt", "username", "password", "email", "roles") VALUES (7, \'2024-01-01 08:00:00\', \'2024-01-01 08:00:00\', \'legacy-src\', \'bcrypt-placeholder\', \'legacy-src@example.com\', \'user\')'))
        await engineQuery(legacyEngine, legacySql('INSERT INTO "category" ("id", "createdAt", "userId", "name") VALUES (9, \'2024-01-01 08:00:00\', 7, \'SrcCat\')'))

        const targetSqlite = path.join(dir, `${engine.type}-from-source.sqlite`)
        await createMigratedSqlite(targetSqlite)
        const report = await migrateLegacy({
            sourceType: engine.type,
            sourceHost: engine.host,
            sourcePort: engine.port,
            sourceUser: engine.user,
            sourcePassword: engine.password,
            sourceDatabase: legacyDb,
            sourceSsl: engine.ssl,
            sourceSslInsecure: engine.sslInsecure,
            target: targetSqlite,
        })
        expect(report.errors).toEqual([])
        expect(report.ok).toBe(true)
        expect(report.tables.user.inserted).toBe(1)
        expect(report.tables.category.inserted).toBe(1)
        const db = new Database(targetSqlite, { readonly: true })
        try {
            expect(db.prepare('SELECT id, email, role, created_at FROM "user"').all()).toEqual([
                { id: '7', email: 'legacy-src@example.com', role: 'user', created_at: '2024-01-01 08:00:00' },
            ])
        } finally {
            db.close()
        }
    })
})

describe.runIf(enabled)('跨引擎目标迁移（PG → MySQL / MySQL → PG）', () => {
    it('PostgreSQL 源 → MySQL 目标与 MySQL 源 → PostgreSQL 目标均写入成功', async () => {
        const pg = engines.postgres
        const mysql = engines.mysql
        // 用 PG 作为源（legacy 表）→ MySQL 目标（已迁移）
        const pgLegacyDb = 'rss_impact_legacy_pg_src'
        const mysqlLegacyDb = 'rss_impact_legacy_mysql_src'
        const pgAdmin = await (async () => {
            const pgModule = await import('pg')
            const Client = pgModule.default?.Client ?? pgModule.Client
            const client = new Client({ host: pg.host, port: pg.port, user: pg.user, password: pg.password, database: 'postgres' })
            await client.connect()
            return client
        })()
        try {
            await pgAdmin.query(`DROP DATABASE IF EXISTS "${pgLegacyDb}"`)
            await pgAdmin.query(`CREATE DATABASE "${pgLegacyDb}"`)
        } finally {
            await pgAdmin.end()
        }
        const pgLegacy = { ...pg, database: pgLegacyDb }
        await engineQuery(pgLegacy, 'CREATE TABLE "user" ("id" integer PRIMARY KEY, "createdAt" timestamp NULL, "updatedAt" timestamp NULL, "username" varchar(128) NOT NULL, "password" varchar(128) NOT NULL, "email" varchar(128) NOT NULL, "roles" varchar(256) NOT NULL)')
        await engineQuery(pgLegacy, 'INSERT INTO "user" ("id", "createdAt", "updatedAt", "username", "password", "email", "roles") VALUES (11, \'2024-05-01 08:00:00\', \'2024-05-01 08:00:00\', \'pg-src\', \'bcrypt\', \'pg-src@example.com\', \'user\')')

        const { createConnection } = await import('mysql2/promise')
        const mysqlAdmin = await createConnection({ host: mysql.host, port: mysql.port, user: mysql.user, password: mysql.password, ssl: mysql.ssl ? { rejectUnauthorized: !mysql.sslInsecure } : undefined })
        try {
            await mysqlAdmin.query(`DROP DATABASE IF EXISTS \`${mysqlLegacyDb}\``)
            await mysqlAdmin.query(`CREATE DATABASE \`${mysqlLegacyDb}\``)
        } finally {
            await mysqlAdmin.end()
        }
        const mysqlLegacy = { ...mysql, database: mysqlLegacyDb }
        const mysqlSql = (sql) => sql.replaceAll('"', '`')
        await engineQuery(mysqlLegacy, mysqlSql('CREATE TABLE "user" ("id" bigint PRIMARY KEY, "createdAt" datetime NULL, "updatedAt" datetime NULL, "username" varchar(128) NOT NULL, "password" varchar(128) NOT NULL, "email" varchar(128) NOT NULL, "roles" varchar(256) NOT NULL)'))
        await engineQuery(mysqlLegacy, mysqlSql('INSERT INTO "user" ("id", "createdAt", "updatedAt", "username", "password", "email", "roles") VALUES (12, \'2024-05-02 08:00:00\', \'2024-05-02 08:00:00\', \'mysql-src\', \'bcrypt\', \'mysql-src@example.com\', \'user\')'))

        const pgToMysql = await migrateLegacy({
            sourceType: 'postgres',
            sourceHost: pg.host,
            sourcePort: pg.port,
            sourceUser: pg.user,
            sourcePassword: pg.password,
            sourceDatabase: pgLegacyDb,
            sourceSsl: pg.ssl,
            sourceSslInsecure: pg.sslInsecure,
            targetType: 'mysql',
            targetHost: mysql.host,
            targetPort: mysql.port,
            targetUser: mysql.user,
            targetPassword: mysql.password,
            targetDatabase: mysql.database,
            targetSsl: mysql.ssl,
            targetSslInsecure: mysql.sslInsecure,
        })
        expect(pgToMysql.errors).toEqual([])
        expect(pgToMysql.ok).toBe(true)
        expect(pgToMysql.tables.user.inserted).toBe(1)
        const pgToMysqlUser = await engineQuery(mysql, 'SELECT id, email, created_at FROM "user" WHERE id = 11')
        expect(pgToMysqlUser).toEqual([{ id: '11', email: 'pg-src@example.com', created_at: '2024-05-01 08:00:00' }])

        const mysqlToPg = await migrateLegacy({
            sourceType: 'mysql',
            sourceHost: mysql.host,
            sourcePort: mysql.port,
            sourceUser: mysql.user,
            sourcePassword: mysql.password,
            sourceDatabase: mysqlLegacyDb,
            sourceSsl: mysql.ssl,
            sourceSslInsecure: mysql.sslInsecure,
            targetType: 'postgres',
            targetHost: pg.host,
            targetPort: pg.port,
            targetUser: pg.user,
            targetPassword: pg.password,
            targetDatabase: pg.database,
            targetSsl: pg.ssl,
            targetSslInsecure: pg.sslInsecure,
        })
        expect(mysqlToPg.errors).toEqual([])
        expect(mysqlToPg.ok).toBe(true)
        expect(mysqlToPg.tables.user.inserted).toBe(1)
        const mysqlToPgUser = await engineQuery(pg, 'SELECT id, email, created_at FROM "user" WHERE id = $1', ['12'])
        expect(mysqlToPgUser.map((row) => ({ id: String(row.id), email: row.email, created: String(row.created_at) }))).toEqual([
            { id: '12', email: 'mysql-src@example.com', created: '2024-05-02 08:00:00' },
        ])
    })
})
