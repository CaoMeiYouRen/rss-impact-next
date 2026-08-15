import { existsSync, mkdirSync } from 'fs'
import { dirname } from 'path'
import type { Database as BetterSqliteDatabase } from 'better-sqlite3'
import type { DataSource, DataSourceOptions, NamingStrategyInterface } from 'typeorm'
import { logger } from '@/server/utils/logger'

let dataSource: DataSource | null = null
let dataSourcePromise: Promise<DataSource> | null = null
let cachedConfig: DataSourceOptions | null = null

/**
 * 数据库日期类型适配
 * SQLite/MySQL 使用 datetime，PostgreSQL 使用 timestamp with time zone。
 */
export function getDateType(dbType?: string): string {
    const actualDbType = dbType || process.env.DATABASE_TYPE || 'sqlite'
    switch (actualDbType) {
        case 'postgres':
            return 'timestamp with time zone'
        case 'sqlite':
        case 'mysql':
        default:
            return 'datetime'
    }
}

async function getDatabaseConfig(): Promise<DataSourceOptions> {
    if (cachedConfig) {
        return cachedConfig
    }
    const dbType = process.env.DATABASE_TYPE ?? 'sqlite'
    const isDev = process.env.NODE_ENV !== 'production'

    // 导入必要的反射元数据
    await import('reflect-metadata')

    // 动态导入命名策略
    const { SnakeCaseNamingStrategy } = await import('./naming-strategy')
    const namingStrategy: NamingStrategyInterface = new SnakeCaseNamingStrategy()

    // 动态导入实体类（避免通过 index 聚合导出导致 ESM 初始化时序问题）
    const [{ User }, { Session }, { Account }] = await Promise.all([
        import('@/server/entities/user.entity'),
        import('@/server/entities/session.entity'),
        import('@/server/entities/account.entity'),
    ])
    const entities = [User, Session, Account]

    const baseConfig: Partial<DataSourceOptions> = {
        namingStrategy,
        synchronize: isDev || process.env.DB_SYNCHRONIZE === 'true',
        logging: process.env.DB_LOGGING === 'true',
        entities,
        migrations: [],
    }

    switch (dbType) {
        case 'sqlite': {
            const dbPath = process.env.DB_PATH ?? '.data/rss-impact.db'
            const dbDir = dirname(dbPath)
            if (!existsSync(dbDir)) {
                mkdirSync(dbDir, { recursive: true })
            }

            cachedConfig = {
                ...baseConfig,
                type: 'better-sqlite3',
                database: dbPath,
                prepareDatabase: (db: BetterSqliteDatabase) => {
                    db.pragma('journal_mode = WAL')
                },
            } as DataSourceOptions
            return cachedConfig
        }
        case 'postgres':
            cachedConfig = {
                ...baseConfig,
                type: 'postgres',
                host: process.env.DB_HOST ?? 'localhost',
                port: Number(process.env.DB_PORT ?? 5432),
                username: process.env.DB_USER ?? 'postgres',
                password: process.env.DB_PASSWORD,
                database: process.env.DB_NAME ?? 'rss_impact',
            } as DataSourceOptions
            return cachedConfig
        case 'mysql':
            cachedConfig = {
                ...baseConfig,
                type: 'mysql',
                host: process.env.DB_HOST ?? 'localhost',
                port: Number(process.env.DB_PORT ?? 3306),
                username: process.env.DB_USER ?? 'root',
                password: process.env.DB_PASSWORD,
                database: process.env.DB_NAME ?? 'rss_impact',
            } as DataSourceOptions
            return cachedConfig
        default:
            throw new Error(`Unsupported database type: ${dbType}`)
    }
}

export async function getDataSource(): Promise<DataSource> {
    if (dataSource?.isInitialized) {
        return dataSource
    }
    if (dataSourcePromise) {
        return dataSourcePromise
    }

    dataSourcePromise = (async () => {
        const { DataSource } = await import('typeorm')
        const config = await getDatabaseConfig()
        dataSource = new DataSource(config)
        await dataSource.initialize()
        return dataSource
    })()

    return dataSourcePromise
}

/**
 * 初始化数据库连接
 */
export async function initializeDatabase(): Promise<DataSource> {
    try {
        const ds = await getDataSource()
        logger.success('Database connection established')
        return ds
    } catch (error) {
        logger.error('Database connection failed:', error)
        throw error
    }
}

/**
 * 关闭数据库连接
 */
export async function closeDatabase(): Promise<void> {
    const ds = await getDataSource()
    if (ds.isInitialized) {
        await ds.destroy()
        logger.info('Database connection closed')
    }
}

export { getDataSource as getDatabase }
