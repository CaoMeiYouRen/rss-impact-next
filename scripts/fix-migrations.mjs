import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * 修正 TypeORM 生成的迁移文件，使其在 SQLite/PostgreSQL 双引擎下均可执行（幂等，可重复运行）。
 *
 * 1. `import type` 修正：typeorm 为 CommonJS 包，Node ESM 的 cjs-module-lexer 无法静态识别其
 *    named exports（MigrationInterface / QueryRunner），导致 ts-node/esm 下报
 *    "does not provide an export named 'MigrationInterface'"。
 *    这两个符号仅在类型位置使用（implements / 参数注解），运行时被擦除，改为 import type 无副作用。
 *
 * 2. SQL 双分支化：SQLite 驱动仅支持 `datetime` 列类型，PostgreSQL 仅支持 `timestamp`；
 *    boolean 列的默认值 SQLite 生成整数 0/1，PostgreSQL 需要 false/true；
 *    UNIQUE 约束名在 PostgreSQL 为 schema 级作用域，temporary 重建表的约束需加前缀避免冲突；
 *    CURRENT_TIMESTAMP 默认值在 PostgreSQL 驱动中归一化为 now() 比较，库列需存 now() 以维持幂等。
 *    将含上述差异的语句改写为按 `queryRunner.dataSource.options.type` 分叉的双分支：
 *    SQLite（better-sqlite3）执行原版，其余引擎执行转换版。
 *    实体侧的日期类型适配见 server/database/type.ts（getDateType）。
 *
 * 用法：`pnpm typeorm migration:generate -d server/database/data-source.ts server/migrations/Xxx`
 * 生成后执行 `node ./scripts/fix-migrations.mjs`。
 */
const MIGRATIONS_DIR = join(import.meta.dirname, '..', 'server', 'migrations')

/** 匹配 import { MigrationInterface, ... } from "typeorm" 的静态导入（含类型擦除安全名单） */
const IMPORT_PATTERN = /import\s*\{([^}]*MigrationInterface[^}]*)\}\s*from\s*['"]typeorm['"]/g
/** 匹配列类型位置的 datetime（"列名" datetime），避免误伤 DEFAULT 等其它位置 */
const DATETIME_TYPE_PATTERN = /"(\w+)"\s+datetime(?=\s|,|\))/g
/** 匹配 boolean 列的整数默认值（SQLite 生成 0/1，PostgreSQL 需要 false/true） */
const BOOLEAN_DEFAULT_PATTERN = /boolean NOT NULL DEFAULT \((0|1)\)/g
/** 匹配 temporary 重建表的 UNIQUE 约束（PostgreSQL 约束名为 schema 级作用域，需改名避免与仍存在的原表冲突）。
 *  注意：仅处理每条语句中的第一个 UQ 约束（当前 schema 每临时表至多一个 UNIQUE 列）；若未来出现多 UNIQUE 列的临时表重建，需扩展为逐约束替换。 */
const TEMP_UQ_PATTERN = /CREATE TABLE "temporary_(\w+)"([^`]*?)CONSTRAINT "UQ_(\w+)"/g
/** 匹配 CURRENT_TIMESTAMP 默认值（PostgreSQL 驱动归一化为 now() 后与 information_schema 的 CURRENT_TIMESTAMP 永不相等，需改写） */
const CURRENT_TIMESTAMP_PATTERN = /DEFAULT \(CURRENT_TIMESTAMP\)/g
/** 匹配方法体直接层（缩进 8 空格）的 query 调用（捕获 CRLF 行尾以便回写）；分支化后内层缩进 12+ 不会重复匹配 */
const TOP_LEVEL_QUERY_PATTERN = /^ {8}await queryRunner\.query\(`([^`]*)`\);(\r?)$/gm
/** 缩进 8 空格（方法体直接层） */
const TOP_LEVEL_INDENT = ' '.repeat(8)
const BRANCH_INDENT = ' '.repeat(12)

/**
 * 将包含跨库差异的 SQL 语句改写为按引擎分叉的双分支语句
 * @param {string} sql 原始 SQL（SQLite 语义：datetime / boolean 0|1）
 * @param {string} eol 行尾（'' 或 '\r'），用于保持 CRLF 文件行尾一致
 * @returns {string} 双分支语句块或 null（无差异时）
 */
function branchSql(sql, eol = '') {
    const hasDiff = DATETIME_TYPE_PATTERN.test(sql)
        || BOOLEAN_DEFAULT_PATTERN.test(sql)
        || TEMP_UQ_PATTERN.test(sql)
        || CURRENT_TIMESTAMP_PATTERN.test(sql)
    if (!hasDiff) {
        return null
    }
    DATETIME_TYPE_PATTERN.lastIndex = 0
    BOOLEAN_DEFAULT_PATTERN.lastIndex = 0
    TEMP_UQ_PATTERN.lastIndex = 0
    CURRENT_TIMESTAMP_PATTERN.lastIndex = 0
    const pgSql = sql
        .replace(DATETIME_TYPE_PATTERN, '"$1" timestamp')
        .replace(BOOLEAN_DEFAULT_PATTERN, (_m, value) => `boolean NOT NULL DEFAULT (${value === '0' ? 'false' : 'true'})`)
        .replace(TEMP_UQ_PATTERN, 'CREATE TABLE "temporary_$1"$2CONSTRAINT "UQ_TMP_$3"')
        .replace(CURRENT_TIMESTAMP_PATTERN, 'DEFAULT (now())')
    return [
        `${TOP_LEVEL_INDENT}if (queryRunner.dataSource.options.type === "better-sqlite3") {`,
        `${BRANCH_INDENT}await queryRunner.query(\`${sql}\`);`,
        `${TOP_LEVEL_INDENT}} else {`,
        `${BRANCH_INDENT}await queryRunner.query(\`${pgSql}\`);`,
        `${TOP_LEVEL_INDENT}}`,
    ].join(`\n${eol}`) + eol
}

let fixedCount = 0
for (const file of readdirSync(MIGRATIONS_DIR)) {
    if (!file.endsWith('.ts')) {
        continue
    }
    const filePath = join(MIGRATIONS_DIR, file)
    const source = readFileSync(filePath, 'utf8')
    let next = source.replace(IMPORT_PATTERN, 'import type { $1 } from "typeorm"')
    next = next.replace(TOP_LEVEL_QUERY_PATTERN, (match, sql, eol) => branchSql(sql, eol) ?? match)
    if (next !== source) {
        writeFileSync(filePath, next)
        fixedCount += 1
        console.log(`fixed: ${file}`)
    }
}
console.log(fixedCount > 0 ? `${fixedCount} migration file(s) fixed.` : 'No migration file needs fixing.')
