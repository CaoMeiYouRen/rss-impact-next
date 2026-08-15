import type { ColumnType } from 'typeorm'

/**
 * 数据库日期类型适配
 * SQLite/MySQL 使用 datetime，PostgreSQL 使用 timestamp（TypeORM 驱动原生类型差异）。
 * 迁移 SQL 通过 scripts/fix-migrations.mjs 将 datetime 列类型改写为 timestamp，保证双引擎可执行；
 * DEFAULT 统一使用 CURRENT_TIMESTAMP（两库原生兼容）。
 */
export function getDateType(dbType?: string): ColumnType {
    const actualDbType = dbType ?? process.env.DATABASE_TYPE ?? 'sqlite'
    switch (actualDbType) {
        case 'postgres':
            return 'timestamp'
        case 'sqlite':
        case 'mysql':
        default:
            return 'datetime'
    }
}
