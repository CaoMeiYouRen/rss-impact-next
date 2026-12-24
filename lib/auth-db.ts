/**
 * Better-Auth 数据库适配层（Kysely 实例工厂）
 *
 * Better-Auth 1.x 仅支持 Kysely / Drizzle / Prisma 等 ORM 抽象，
 * 不兼容 TypeORM DataSource。本项目认证表（user/session/account）由 TypeORM 迁移创建，
 * 此处使用 Kysely 直连同一数据库文件/实例读写认证表（autoMigrate 关闭，避免与迁移冲突）。
 *
 * 列名约定：认证表列名与实体声明一致（snake_case），与 TypeORM namingStrategy 对齐。
 */

import { existsSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { Kysely, MysqlDialect, PostgresDialect, SqliteDialect } from 'kysely'
import Database from 'better-sqlite3'
import { createPool as createMysqlPool } from 'mysql2'
import { Pool as PgPool } from 'pg'
import { applyLegacyEnvAliases } from '@/server/utils/env-compat'

/** 创建认证数据库实例（Better-Auth 模块初始化时调用，返回 Kysely 实例） */
export function createAuthDb(): Kysely<never> {
    applyLegacyEnvAliases()
    const dbType = process.env.DATABASE_TYPE ?? 'sqlite'
    switch (dbType) {
        case 'postgres': {
            return new Kysely({
                dialect: new PostgresDialect({
                    pool: new PgPool({
                        host: process.env.DB_HOST ?? 'localhost',
                        port: Number(process.env.DB_PORT ?? 5432),
                        user: process.env.DB_USER ?? 'postgres',
                        password: process.env.DB_PASSWORD,
                        database: process.env.DB_NAME ?? 'rss_impact',
                        ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED !== 'false' } : undefined,
                    }),
                }),
            })
        }
        case 'mysql': {
            return new Kysely({
                dialect: new MysqlDialect({
                    pool: () => Promise.resolve(createMysqlPool({
                        host: process.env.DB_HOST ?? 'localhost',
                        port: Number(process.env.DB_PORT ?? 3306),
                        user: process.env.DB_USER ?? 'root',
                        password: process.env.DB_PASSWORD,
                        database: process.env.DB_NAME ?? 'rss_impact',
                        ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED !== 'false' } : undefined,
                    })),
                }),
            })
        }
        default: {
            const dbPath = process.env.DB_PATH ?? '.data/rss-impact.db'
            const dbDir = dirname(dbPath)
            if (!existsSync(dbDir)) {
                mkdirSync(dbDir, { recursive: true })
            }
            return new Kysely({
                dialect: new SqliteDialect({
                    database: new Database(dbPath),
                }),
            })
        }
    }
}
