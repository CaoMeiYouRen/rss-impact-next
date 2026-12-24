import { existsSync, mkdirSync } from 'fs'
import { dirname, resolve } from 'path'
import type { Database as BetterSqliteDatabase } from 'better-sqlite3'
import type { DataSource, DataSourceOptions, NamingStrategyInterface } from 'typeorm'
import { getDateType } from './type'
import { bundledMigrations } from './migrations'
import { logger } from '@/server/utils/logger'
import { applyLegacyEnvAliases } from '@/server/utils/env-compat'

// 兼容导出：getDateType 的权威定义在 ./type（供装饰器与文档指向），此处 re-export 保持既有引用可用
export { getDateType }

let dataSource: DataSource | null = null
let dataSourcePromise: Promise<DataSource> | null = null
let cachedConfig: DataSourceOptions | null = null

/**
 * 获取数据库配置（供运行时与 TypeORM CLI 共用）
 */
export async function getDatabaseConfig(): Promise<DataSourceOptions> {
    applyLegacyEnvAliases()
    if (cachedConfig) {
        return cachedConfig
    }
    const isDev = process.env.NODE_ENV !== 'production'
    const dbType = process.env.DATABASE_TYPE ?? 'sqlite'

    // 导入必要的反射元数据
    await import('reflect-metadata')

    // 动态导入命名策略
    const { SnakeCaseNamingStrategy } = await import('./naming-strategy')
    const namingStrategy: NamingStrategyInterface = new SnakeCaseNamingStrategy()

    // 动态导入实体类（避免通过 index 聚合导出导致 ESM 初始化时序问题）
    const [
        { User },
        { Session },
        { Account },
        { Category },
        { Feed },
        { Article },
        { ProxyConfig },
        { Hook },
        { HookLog },
        { CustomQuery },
        { Resource },
        { DailyCount },
        { Verification },
    ] = await Promise.all([
        import('@/server/entities/user.entity'),
        import('@/server/entities/session.entity'),
        import('@/server/entities/account.entity'),
        import('@/server/entities/category.entity'),
        import('@/server/entities/feed.entity'),
        import('@/server/entities/article.entity'),
        import('@/server/entities/proxy-config.entity'),
        import('@/server/entities/hook.entity'),
        import('@/server/entities/hook-log.entity'),
        import('@/server/entities/custom-query.entity'),
        import('@/server/entities/resource.entity'),
        import('@/server/entities/daily-count.entity'),
        import('@/server/entities/verification.entity'),
    ])
    const entities = [User, Session, Account, Category, Feed, Article, ProxyConfig, Hook, HookLog, CustomQuery, Resource, DailyCount, Verification]

    // Nitro 构建产物（Docker/单文件部署）不含源码 migrations 目录，回退到静态打包的迁移类
    const hasMigrationDirectory = existsSync('server/migrations') || existsSync(resolve(process.cwd(), 'server/migrations'))
    const baseConfig: Partial<DataSourceOptions> = {
        namingStrategy,
        // schema 由迁移统一管理：仅当显式开启 DB_SYNCHRONIZE 时才同步（开发调试兜底）
        synchronize: process.env.DB_SYNCHRONIZE === 'true',
        // 开发环境启动时自动执行迁移，生产环境由部署流程显式 migration:run 或设置 DB_MIGRATIONS_RUN=true
        migrationsRun: isDev || process.env.DB_MIGRATIONS_RUN === 'true',
        logging: process.env.DB_LOGGING === 'true',
        entities,
        migrations: hasMigrationDirectory ? ['server/migrations/**/*{.ts,.js}'] : bundledMigrations,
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
                ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED !== 'false' } : undefined,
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
                ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED !== 'false' } : undefined,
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
