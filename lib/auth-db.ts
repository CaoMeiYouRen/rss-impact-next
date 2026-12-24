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
import { resolveDbConnectionEnv } from '@/server/database/env'

/** 创建认证数据库实例（Better-Auth 模块初始化时调用，返回 Kysely 实例） */
export function createAuthDb(): Kysely<never> {
    applyLegacyEnvAliases()
    const dbEnv = resolveDbConnectionEnv()
    const dbType = dbEnv.dbType
    switch (dbType) {
        case 'postgres': {
            return new Kysely({
                dialect: new PostgresDialect({
                    pool: new PgPool({
                        host: dbEnv.host,
                        port: dbEnv.port,
                        user: dbEnv.user,
                        password: dbEnv.password,
                        database: dbEnv.database,
                        ssl: dbEnv.ssl ? { rejectUnauthorized: dbEnv.rejectUnauthorized } : undefined,
                    }),
                }),
            })
        }
        case 'mysql': {
            return new Kysely({
                dialect: new MysqlDialect({
                    pool: () => Promise.resolve(createMysqlPool({
                        host: dbEnv.host,
                        port: dbEnv.port,
                        user: dbEnv.user,
                        password: dbEnv.password,
                        database: dbEnv.database,
                        ssl: dbEnv.ssl ? { rejectUnauthorized: dbEnv.rejectUnauthorized } : undefined,
                    })),
                }),
            })
        }
        default: {
            const dbPath = dbEnv.sqlitePath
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
