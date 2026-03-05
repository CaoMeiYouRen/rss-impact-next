import { existsSync, mkdirSync } from 'fs'
import { dirname } from 'path'
import type { Database as BetterSqliteDatabase } from 'better-sqlite3'
import type { DataSource, DataSourceOptions, NamingStrategyInterface } from 'typeorm'

let dataSource: DataSource | null = null
let dataSourcePromise: Promise<DataSource> | null = null
let cachedConfig: DataSourceOptions | null = null

async function getDatabaseConfig(): Promise<DataSourceOptions> {
    if (cachedConfig) { return cachedConfig }
    const dbType = process.env.DATABASE_TYPE ?? 'sqlite'
    const isDev = process.env.NODE_ENV !== 'production'

    // 导入必要的反射元数据
    await import('reflect-metadata')

    // 动态导入命名策略
    const { SnakeCaseNamingStrategy } = await import('../utils/naming-strategy')
    const namingStrategy: NamingStrategyInterface = new SnakeCaseNamingStrategy()

    // 动态导入实体类（避免通过 index 聚合导出导致 ESM 初始化时序问题）
    const [{ User }, { Session }, { Account }] = await Promise.all([
        import('../entities/user.entity'),
        import('../entities/session.entity'),
        import('../entities/account.entity'),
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
    if (dataSource?.isInitialized) { return dataSource }
    if (dataSourcePromise) { return dataSourcePromise }

    dataSourcePromise = (async () => {
        const { DataSource } = await import('typeorm')
        const config = await getDatabaseConfig()
        dataSource = new DataSource(config)
        await dataSource.initialize()
        return dataSource
    })()

    return dataSourcePromise
}
