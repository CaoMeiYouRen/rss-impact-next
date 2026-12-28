/**
 * 迁移 CLI 参数解析（纯函数，便于单测）。
 * 密码仅从环境变量读取（--source-password-env / --target-password-env / MIGRATION_ADMIN_PASSWORD），
 * 不接受命令行明文密码，避免出现在进程列表或 shell 历史。
 */

export const HELP_TEXT = `用法: pnpm run migrate:legacy -- [选项]

旧版 rss-impact-server → 新版 rss-impact-next 离线只读迁移（保留旧 ID 与 CustomQuery key）

数据源/目标：
  --source-type <sqlite|mysql|postgres>   源数据库类型（默认 sqlite）
  --source <path>                         SQLite 源库文件（只读打开）
  --source-host/--source-port/--source-user/--source-database  MySQL/PostgreSQL 源连接
  --source-password-env <ENV_NAME>        源库密码所在环境变量（默认 LEGACY_SOURCE_PASSWORD）
  --source-ssl                            MySQL/PostgreSQL 源连接使用 TLS（默认校验证书）
  --source-ssl-insecure                   源连接 TLS 不校验证书（自签证书/本地容器，注意 MITM 风险）
                                          源/目标密码默认从 LEGACY_SOURCE_PASSWORD / LEGACY_TARGET_PASSWORD 读取
  --target-type <sqlite|mysql|postgres>   目标数据库类型（默认 sqlite，需已执行新版迁移）
  --target <path>                         SQLite 目标库文件
  --target-host/--target-port/--target-user/--target-database  MySQL/PostgreSQL 目标连接
  --target-password-env <ENV_NAME>        目标库密码所在环境变量（默认 LEGACY_TARGET_PASSWORD）
  --target-ssl                            MySQL/PostgreSQL 目标连接使用 TLS（默认校验证书）
  --target-ssl-insecure                   目标连接 TLS 不校验证书（自签证书/本地容器，注意 MITM 风险）

运行选项：
  --dry-run                               只读取/计算并生成报告，不写入目标库
  --backup <path>                         写入前复制 SQLite 目标库备份（PG 用 pg_dump，MySQL 用 mysqldump）
  --report <path>                         输出 JSON 报告（不含密码/密钥/配置原文）
  --admin-email <email>                   迁移后为该管理员设置新密码（密码从 MIGRATION_ADMIN_PASSWORD 读取，通常必须设置以便登录新库）
  --auth0-provider-id <id>                旧 auth0Id 映射到 Account 的 providerId（默认 auth0；仅字母/数字/-/_、≤64、不可为 credential；新环境 OIDC_PROVIDER_ID 需一致）
  --help                                  显示帮助

说明：
  - 旧密码（bcrypt）与新 Better-Auth scrypt 不兼容，不迁移；请用 --admin-email + MIGRATION_ADMIN_PASSWORD 引导管理员密码，
    或迁移后通过管理端重置密码。
  - 旧 accessToken / demo 用户 / 含内嵌凭据的代理 URL 不迁移，报告中记录计数与样例。
  - dry-run 的 inserted 为“计划写入数”，不执行最终唯一约束/长度等写入校验。
  - 旧 CustomQuery 的 id 与 key 原样保留，旧 /api/custom-query/rss/:id?key= 链接继续可用。
`

const STRING_OPTIONS = new Set([
    'source-type',
    'source',
    'source-host',
    'source-port',
    'source-user',
    'source-database',
    'source-password-env',
    'target-type',
    'target',
    'target-host',
    'target-port',
    'target-user',
    'target-database',
    'target-password-env',
    'backup',
    'report',
    'admin-email',
    'auth0-provider-id',
])

export function parseCliArgs(argv, env = process.env) {
    const values = {}
    let dryRun = false
    let sourceSsl = false
    let sourceSslInsecure = false
    let targetSsl = false
    let targetSslInsecure = false
    let help = false
    for (let index = 0; index < argv.length; index += 1) {
        const arg = argv[index]
        if (arg === '--') {
            // pnpm run <script> -- ... 会保留参数分隔符；忽略之
            continue
        }
        if (arg === '--help' || arg === '-h') {
            help = true
            continue
        }
        if (arg === '--dry-run') {
            dryRun = true
            continue
        }
        if (arg === '--source-ssl') {
            sourceSsl = true
            continue
        }
        if (arg === '--source-ssl-insecure') {
            sourceSsl = true
            sourceSslInsecure = true
            continue
        }
        if (arg === '--target-ssl') {
            targetSsl = true
            continue
        }
        if (arg === '--target-ssl-insecure') {
            targetSsl = true
            targetSslInsecure = true
            continue
        }
        if (!arg.startsWith('--')) {
            throw new Error(`无法识别的参数: ${arg}`)
        }
        const key = arg.slice(2)
        if (!STRING_OPTIONS.has(key)) {
            throw new Error(`未知选项: ${arg}`)
        }
        const value = argv[index + 1]
        if (value === undefined || value.startsWith('--')) {
            throw new Error(`选项 ${arg} 缺少取值`)
        }
        values[key] = value
        index += 1
    }
    if (help) {
        return { help: true }
    }
    const sourcePasswordEnv = values['source-password-env'] ?? 'LEGACY_SOURCE_PASSWORD'
    const targetPasswordEnv = values['target-password-env'] ?? 'LEGACY_TARGET_PASSWORD'
    const options = {
        sourceType: values['source-type'] ?? 'sqlite',
        source: values.source,
        sourceHost: values['source-host'],
        sourcePort: values['source-port'] ? Number(values['source-port']) : undefined,
        sourceUser: values['source-user'],
        sourceDatabase: values['source-database'],
        sourcePassword: env[sourcePasswordEnv] ?? '',
        sourceSsl,
        sourceSslInsecure,
        targetType: values['target-type'] ?? 'sqlite',
        target: values.target,
        targetHost: values['target-host'],
        targetPort: values['target-port'] ? Number(values['target-port']) : undefined,
        targetUser: values['target-user'],
        targetDatabase: values['target-database'],
        targetPassword: env[targetPasswordEnv] ?? '',
        targetSsl,
        targetSslInsecure,
        dryRun,
        backup: values.backup,
        reportPath: values.report,
        adminEmail: values['admin-email'],
        adminPassword: env.MIGRATION_ADMIN_PASSWORD ?? '',
        auth0ProviderId: values['auth0-provider-id'] ?? 'auth0',
    }
    for (const [label, port] of [['source-port', options.sourcePort], ['target-port', options.targetPort]]) {
        if (port !== undefined && (!Number.isInteger(port) || port <= 0 || port > 65535)) {
            throw new Error(`--${label} 必须是 1-65535 的整数`)
        }
    }
    return { help: false, options }
}
