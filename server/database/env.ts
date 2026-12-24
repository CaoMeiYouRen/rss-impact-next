/**
 * 数据库连接环境变量解析（空字符串视为未设置，统一回退引擎默认值）
 *
 * 兼容 Compose 透传空值（如 `DB_PORT: ""`）与旧版环境变量映射后的值。
 */
export interface DbConnectionEnv {
    dbType: string
    sqlitePath: string
    host: string
    port: number
    user: string
    password: string | undefined
    database: string
    ssl: boolean
    rejectUnauthorized: boolean
}

function trimmedOrUndefined(value: string | undefined): string | undefined {
    const trimmed = value?.trim()
    return trimmed && trimmed.length > 0 ? trimmed : undefined
}

export function resolveDbConnectionEnv(env: NodeJS.ProcessEnv = process.env): DbConnectionEnv {
    const dbType = trimmedOrUndefined(env.DATABASE_TYPE)?.toLowerCase() ?? 'sqlite'
    const defaultPort = dbType === 'mysql' ? 3306 : 5432
    const parsedPort = Number(trimmedOrUndefined(env.DB_PORT))
    const port = Number.isInteger(parsedPort) && parsedPort > 0 && parsedPort <= 65535 ? parsedPort : defaultPort
    const rawPassword = env.DB_PASSWORD
    return {
        dbType,
        sqlitePath: trimmedOrUndefined(env.DB_PATH) ?? '.data/rss-impact.db',
        host: trimmedOrUndefined(env.DB_HOST) ?? 'localhost',
        port,
        user: trimmedOrUndefined(env.DB_USER) ?? (dbType === 'mysql' ? 'root' : 'postgres'),
        password: rawPassword === undefined || rawPassword === '' ? undefined : rawPassword,
        database: trimmedOrUndefined(env.DB_NAME) ?? 'rss_impact',
        ssl: env.DB_SSL === 'true',
        rejectUnauthorized: env.DB_SSL_REJECT_UNAUTHORIZED !== 'false',
    }
}
