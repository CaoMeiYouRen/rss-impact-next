/**
 * 旧库离线迁移执行器：读取旧库（只读）→ 转换 → 写入已迁移的新库。
 *
 * - 保留旧版主键（字符串形式），保证旧 CustomQuery `/api/custom-query/rss/:id?key=` 链接兼容；
 * - 幂等：目标已存在同 id 行时跳过（skippedExisting）；
 * - 支持 --dry-run（不写目标）、--backup（SQLite 目标先复制备份）、--report JSON；
 * - 旧密码哈希（bcrypt）不迁移；可选 --admin-email + MIGRATION_ADMIN_PASSWORD 为新库管理员设置新密码；
 * - 报告与日志不包含密码、token、密钥或配置原文。
 */
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { hashPassword } from 'better-auth/crypto'
import {
    AUTH0_PROVIDER_DEFAULT,
    CREDENTIAL_PROVIDER,
    CUSTOM_QUERY_KEY_PREFIX,
    LEGACY_TABLES,
    TARGET_TABLES,
} from './constants.mjs'
import { createEmptyTarget, createSourceReader, createTargetWriter } from './adapters.mjs'
import {
    mapLegacyArticle,
    mapLegacyCategory,
    mapLegacyCustomQuery,
    mapLegacyDailyCount,
    mapLegacyFeed,
    mapLegacyHook,
    mapLegacyHookLog,
    mapLegacyProxyConfig,
    mapLegacyResource,
    mapLegacyUser,
} from './transform.mjs'

const REQUIRED_TARGET_TABLES = [
    'user',
    'account',
    'category',
    'proxy_config',
    'feed',
    'article',
    'hook',
    'custom_query',
    'resource',
    'daily_count',
    'hook_log',
    'feed_hooks',
    'category_custom_queries',
    'feed_custom_queries',
    'hook_log_articles',
    'session',
    'verification',
]

const MAX_WARNING_SAMPLES = 50

function createReport(options) {
    return {
        ok: true,
        dryRun: Boolean(options.dryRun),
        sourceType: options.sourceType,
        targetType: options.targetType,
        startedAt: new Date().toISOString(),
        finishedAt: null,
        durationMs: 0,
        backupCreated: false,
        tables: {},
        warnings: { counts: {}, samples: [] },
        errors: [],
        passwordResetUsers: 0,
    }
}

function ensureStats(report, key) {
    if (!report.tables[key]) {
        report.tables[key] = { read: 0, inserted: 0, skippedExisting: 0, skippedInvalid: 0 }
    }
    return report.tables[key]
}

function addWarning(report, reason, table, id) {
    report.warnings.counts[reason] = (report.warnings.counts[reason] ?? 0) + 1
    if (report.warnings.samples.length < MAX_WARNING_SAMPLES) {
        report.warnings.samples.push({ table, id: id === undefined || id === null ? '' : String(id), reason })
    }
}

export function redactErrorMessage(message, secrets = []) {
    let text = String(message ?? 'unknown error')
    for (const secret of secrets) {
        if (typeof secret === 'string' && secret.length > 0) {
            text = text.split(secret).join('[REDACTED]')
        }
    }
    text = text
        .replace(/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/gu, '[redacted-email]')
        .replace(/'(?:[^']|''){1,200}'/gu, `'[redacted]'`)
        .replace(/"[^"]{1,200}"/gu, `"[redacted]"`)
    return text.length > 500 ? `${text.slice(0, 500)}…` : text
}

function validateOptions(options) {
    const types = ['sqlite', 'mysql', 'postgres']
    const sourceType = options.sourceType ?? 'sqlite'
    const targetType = options.targetType ?? 'sqlite'
    if (!types.includes(sourceType)) {
        throw new Error(`不支持的源数据库类型: ${sourceType}`)
    }
    if (!types.includes(targetType)) {
        throw new Error(`不支持的目标数据库类型: ${targetType}`)
    }
    if (sourceType === 'sqlite' && !options.source) {
        throw new Error('SQLite 源库需要 --source <文件路径>')
    }
    if (targetType === 'sqlite' && !options.target) {
        throw new Error('SQLite 目标库需要 --target <文件路径>')
    }
    if (options.backup) {
        if (options.dryRun) {
            throw new Error('--dry-run 模式不需要 --backup')
        }
        if (targetType !== 'sqlite') {
            throw new Error('--backup 仅支持 SQLite 目标；PostgreSQL 请使用 pg_dump，MySQL 请使用 mysqldump 备份')
        }
        if (!existsSync(options.target)) {
            throw new Error('目标 SQLite 文件不存在，无法备份')
        }
    }
    if (options.adminEmail && (!options.adminPassword || options.adminPassword.length < 8)) {
        throw new Error('设置管理员密码需通过环境变量 MIGRATION_ADMIN_PASSWORD 提供至少 8 个字符的密码')
    }
    const auth0ProviderId = String(options.auth0ProviderId ?? AUTH0_PROVIDER_DEFAULT)
    if (!/^[a-z0-9_-]{1,64}$/u.test(auth0ProviderId) || auth0ProviderId === CREDENTIAL_PROVIDER) {
        throw new Error('--auth0-provider-id 仅允许字母/数字/-/_（≤64 字符）且不可为保留值 credential')
    }
    if (sourceType === 'sqlite' && targetType === 'sqlite' && resolve(options.source) === resolve(options.target)) {
        throw new Error('源库与目标库不能是同一个 SQLite 文件（源库必须保持只读）')
    }
    if (sourceType === targetType && sourceType !== 'sqlite'
        && (options.sourceHost ?? 'localhost') === (options.targetHost ?? 'localhost')
        && Number(options.sourcePort ?? (sourceType === 'postgres' ? 5432 : 3306)) === Number(options.targetPort ?? (targetType === 'postgres' ? 5432 : 3306))
        && options.sourceDatabase === options.targetDatabase) {
        throw new Error('源库与目标库不能指向同一个数据库实例（源库必须保持只读）')
    }
    if (options.backup) {
        if (resolve(options.backup) === resolve(options.target) || (sourceType === 'sqlite' && resolve(options.backup) === resolve(options.source))) {
            throw new Error('--backup 路径不能与源库或目标库相同')
        }
    }
    return { sourceType, targetType }
}

export async function migrateLegacy(rawOptions = {}) {
    const options = {
        ...rawOptions,
        dryRun: Boolean(rawOptions.dryRun),
        auth0ProviderId: rawOptions.auth0ProviderId || AUTH0_PROVIDER_DEFAULT,
    }
    const report = createReport(options)
    const startedAt = Date.now()
    const secrets = [options.sourcePassword, options.targetPassword, options.adminPassword].filter(Boolean)
    let source
    let target
    let inTransaction = false
    try {
        const { sourceType, targetType } = validateOptions(options)
        if (options.backup) {
            mkdirSync(dirname(options.backup), { recursive: true })
            // 使用 SQLite backup API 生成 WAL 下一致快照（避免直接复制主库遗漏 -wal 内容）
            const { default: Database } = await import('better-sqlite3')
            const backupSource = new Database(options.target, { readonly: true, fileMustExist: true })
            try {
                await backupSource.backup(options.backup)
            } finally {
                backupSource.close()
            }
            report.backupCreated = true
        }
        source = await createSourceReader({
            type: sourceType,
            file: options.source,
            host: options.sourceHost,
            port: options.sourcePort,
            user: options.sourceUser,
            password: options.sourcePassword,
            database: options.sourceDatabase,
            ssl: options.sourceSsl,
            sslInsecure: options.sourceSslInsecure,
        })
        if (!await source.hasTable(LEGACY_TABLES.user)) {
            throw new Error('源库缺少 user 表，请确认 --source 指向旧版 rss-impact 数据库')
        }
        if (targetType === 'sqlite' && options.dryRun && !existsSync(options.target)) {
            target = createEmptyTarget()
            addWarning(report, 'target_empty_assumed', 'target', '')
        } else {
            target = await createTargetWriter({
                type: targetType,
                file: options.target,
                host: options.targetHost,
                port: options.targetPort,
                user: options.targetUser,
                password: options.targetPassword,
                database: options.targetDatabase,
                ssl: options.targetSsl,
                sslInsecure: options.targetSslInsecure,
                readOnly: options.dryRun,
            })
        }
        if (targetType !== 'sqlite' || existsSync(options.target)) {
            const missingTables = []
            for (const table of REQUIRED_TARGET_TABLES) {
                if (!await target.hasTable(table)) {
                    missingTables.push(table)
                }
            }
            if (missingTables.length > 0 && target) {
                const assumedEmpty = targetType === 'sqlite' && options.dryRun && !existsSync(options.target)
                if (!assumedEmpty) {
                    throw new Error(`目标库缺少表 ${missingTables.join(', ')}，请先运行数据库迁移（typeorm migration:run 或启动应用并设置 DB_MIGRATIONS_RUN=true）`)
                }
            }
        }

        const readLegacy = async (table) => {
            if (!await source.hasTable(table)) {
                addWarning(report, `missing_table:${table}`, table, '')
                return []
            }
            return source.readTable(table)
        }

        const legacyUsers = await readLegacy(LEGACY_TABLES.user)
        const legacyCategories = await readLegacy(LEGACY_TABLES.category)
        const legacyProxies = await readLegacy(LEGACY_TABLES.proxyConfig)
        const legacyFeeds = await readLegacy(LEGACY_TABLES.feed)
        const legacyArticles = await readLegacy(LEGACY_TABLES.article)
        const legacyHooks = await readLegacy(LEGACY_TABLES.hook)
        const legacyCustomQueries = await readLegacy(LEGACY_TABLES.customQuery)
        const legacyResources = await readLegacy(LEGACY_TABLES.resource)
        const legacyDailyCounts = await readLegacy(LEGACY_TABLES.dailyCount)
        const legacyHookLogs = await readLegacy(LEGACY_TABLES.webhookLog)
        const legacyFeedHooks = await readLegacy(LEGACY_TABLES.feedHooks)
        const legacyQueryCategories = await readLegacy(LEGACY_TABLES.customQueryCategories)
        const legacyQueryFeeds = await readLegacy(LEGACY_TABLES.customQueryFeeds)
        const legacyLogArticles = await readLegacy(LEGACY_TABLES.webhookLogArticles)

        if (!options.dryRun) {
            await target.begin()
            inTransaction = true
        }

        const refs = {
            users: new Set(),
            categories: new Set(),
            proxyConfigs: new Set(),
            feeds: new Set(),
            articles: new Set(),
            hooks: new Set(),
            customQueries: new Set(),
            hookLogs: new Set(),
        }

        // 1) 用户 + Auth0 绑定账号
        const userStats = ensureStats(report, 'user')
        const accountStats = ensureStats(report, 'account')
        const legacyUserEmails = new Set()
        for (const row of legacyUsers) {
            userStats.read += 1
            const mapped = mapLegacyUser(row, options.auth0ProviderId)
            if (mapped.skip) {
                userStats.skippedInvalid += 1
                addWarning(report, mapped.skip, 'user', row.id)
                continue
            }
            const warnings = mapped.warnings ?? []
            if (mapped.auth0Account) {
                warnings.push('auth0_account_migrated')
            }
            for (const reason of warnings) {
                addWarning(report, reason, 'user', mapped.user.id)
            }
            refs.users.add(mapped.user.id)
            legacyUserEmails.add(mapped.user.email)
            if (await target.existsWhere(TARGET_TABLES.user, { id: mapped.user.id })) {
                userStats.skippedExisting += 1
            } else {
                if (!options.dryRun) {
                    await target.insert(TARGET_TABLES.user, mapped.user)
                }
                userStats.inserted += 1
            }
            if (mapped.auth0Account) {
                accountStats.read += 1
                if (await target.existsWhere(TARGET_TABLES.account, { id: mapped.auth0Account.id })) {
                    accountStats.skippedExisting += 1
                } else {
                    if (!options.dryRun) {
                        await target.insert(TARGET_TABLES.account, mapped.auth0Account)
                    }
                    accountStats.inserted += 1
                }
            }
        }

        const processTable = async (key, targetTable, rows, mapper, refsSet) => {
            const stats = ensureStats(report, key)
            stats.read = rows.length
            for (const row of rows) {
                const mapped = await mapper(row)
                if (mapped.skip) {
                    stats.skippedInvalid += 1
                    addWarning(report, mapped.skip, key, row.id)
                    continue
                }
                const targetRow = mapped.row
                for (const reason of mapped.warnings ?? []) {
                    addWarning(report, reason, key, targetRow.id ?? row.id)
                }
                if (targetRow.user_id !== undefined && !refs.users.has(String(targetRow.user_id))) {
                    stats.skippedInvalid += 1
                    addWarning(report, `${key}_missing_user`, key, targetRow.id)
                    continue
                }
                if (await target.existsWhere(targetTable, { id: targetRow.id })) {
                    stats.skippedExisting += 1
                    refsSet?.add(targetRow.id)
                    continue
                }
                if (!options.dryRun) {
                    await target.insert(targetTable, targetRow)
                }
                stats.inserted += 1
                refsSet?.add(targetRow.id)
            }
        }

        await processTable('category', TARGET_TABLES.category, legacyCategories, mapLegacyCategory, refs.categories)
        await processTable('proxy_config', TARGET_TABLES.proxyConfig, legacyProxies, mapLegacyProxyConfig, refs.proxyConfigs)
        await processTable('feed', TARGET_TABLES.feed, legacyFeeds, (row) => mapLegacyFeed(row, refs), refs.feeds)
        await processTable('article', TARGET_TABLES.article, legacyArticles, (row) => mapLegacyArticle(row, refs), refs.articles)
        await processTable('hook', TARGET_TABLES.hook, legacyHooks, (row) => mapLegacyHook(row, refs), refs.hooks)

        const processJoin = async ({ key, targetTable, rows, mapLegacyRow, refsSets, invalidReason }) => {
            const stats = ensureStats(report, key)
            stats.read = rows.length
            for (const row of rows) {
                const mapped = mapLegacyRow(row)
                if (!mapped) {
                    stats.skippedInvalid += 1
                    addWarning(report, invalidReason, key, row.id ?? '')
                    continue
                }
                if (!refsSets.every(([column, set]) => set.has(mapped[column]))) {
                    stats.skippedInvalid += 1
                    addWarning(report, `${key}_missing_reference`, key, row.id ?? '')
                    continue
                }
                if (await target.existsWhere(targetTable, mapped)) {
                    stats.skippedExisting += 1
                    continue
                }
                if (!options.dryRun) {
                    await target.insert(targetTable, mapped)
                }
                stats.inserted += 1
            }
        }

        await processJoin({
            key: 'feed_hooks',
            targetTable: TARGET_TABLES.feedHooks,
            rows: legacyFeedHooks,
            mapLegacyRow: (row) => {
                const feedId = row.feedId === null || row.feedId === undefined ? null : String(row.feedId)
                const hookId = row.hookId === null || row.hookId === undefined ? null : String(row.hookId)
                if (!feedId || !hookId) {
                    return null
                }
                return { hook_id: hookId, feed_id: feedId }
            },
            refsSets: [['feed_id', refs.feeds], ['hook_id', refs.hooks]],
            invalidReason: 'feed_hooks_invalid_row',
        })

        const seenQueryKeys = new Set()
        const processCustomQueryRow = async (row) => {
            const mapped = mapLegacyCustomQuery(row)
            if (mapped.skip) {
                return mapped
            }
            const targetRow = mapped.row
            if (await target.existsWhere(TARGET_TABLES.customQuery, { id: targetRow.id })) {
                return mapped
            }
            if (!targetRow.key) {
                targetRow.key = `${CUSTOM_QUERY_KEY_PREFIX}:${randomUUID()}`
                mapped.warnings.push('custom_query_missing_key_generated')
            } else {
                let duplicate = seenQueryKeys.has(targetRow.key)
                if (!duplicate && await target.existsWhere(TARGET_TABLES.customQuery, { key: targetRow.key })) {
                    const existing = await target.findOne(TARGET_TABLES.customQuery, { key: targetRow.key })
                    duplicate = !existing || String(existing.id) !== targetRow.id
                }
                if (duplicate) {
                    targetRow.key = `${CUSTOM_QUERY_KEY_PREFIX}:${randomUUID()}`
                    mapped.warnings.push('custom_query_duplicate_key_regenerated')
                }
            }
            seenQueryKeys.add(targetRow.key)
            return mapped
        }
        await processTable('custom_query', TARGET_TABLES.customQuery, legacyCustomQueries, processCustomQueryRow, refs.customQueries)

        await processJoin({
            key: 'category_custom_queries',
            targetTable: TARGET_TABLES.customQueryCategories,
            rows: legacyQueryCategories,
            mapLegacyRow: (row) => {
                const customQueryId = row.customQueryId === null || row.customQueryId === undefined ? null : String(row.customQueryId)
                const categoryId = row.categoryId === null || row.categoryId === undefined ? null : String(row.categoryId)
                if (!customQueryId || !categoryId) {
                    return null
                }
                return { custom_query_id: customQueryId, category_id: categoryId }
            },
            refsSets: [['custom_query_id', refs.customQueries], ['category_id', refs.categories]],
            invalidReason: 'category_custom_queries_invalid_row',
        })
        await processJoin({
            key: 'feed_custom_queries',
            targetTable: TARGET_TABLES.customQueryFeeds,
            rows: legacyQueryFeeds,
            mapLegacyRow: (row) => {
                const customQueryId = row.customQueryId === null || row.customQueryId === undefined ? null : String(row.customQueryId)
                const feedId = row.feedId === null || row.feedId === undefined ? null : String(row.feedId)
                if (!customQueryId || !feedId) {
                    return null
                }
                return { custom_query_id: customQueryId, feed_id: feedId }
            },
            refsSets: [['custom_query_id', refs.customQueries], ['feed_id', refs.feeds]],
            invalidReason: 'feed_custom_queries_invalid_row',
        })

        await processTable('resource', TARGET_TABLES.resource, legacyResources, mapLegacyResource)
        await processTable('daily_count', TARGET_TABLES.dailyCount, legacyDailyCounts, mapLegacyDailyCount)
        await processTable('hook_log', TARGET_TABLES.hookLog, legacyHookLogs, (row) => mapLegacyHookLog(row, refs), refs.hookLogs)

        await processJoin({
            key: 'hook_log_articles',
            targetTable: TARGET_TABLES.hookLogArticles,
            rows: legacyLogArticles,
            mapLegacyRow: (row) => {
                const hookLogId = row.webhookLogId === null || row.webhookLogId === undefined ? null : String(row.webhookLogId)
                const articleId = row.articleId === null || row.articleId === undefined ? null : String(row.articleId)
                if (!hookLogId || !articleId) {
                    return null
                }
                return { hook_log_id: hookLogId, article_id: articleId }
            },
            refsSets: [['hook_log_id', refs.hookLogs], ['article_id', refs.articles]],
            invalidReason: 'hook_log_articles_invalid_row',
        })

        // 可选：为指定管理员邮箱设置新密码（旧 bcrypt 哈希不迁移）
        if (options.adminEmail) {
            const adminEmail = options.adminEmail.trim().toLowerCase()
            const existing = await target.findOne(TARGET_TABLES.user, { email: adminEmail })
            if (!existing && !(options.dryRun && legacyUserEmails.has(adminEmail))) {
                throw new Error('未找到 --admin-email 对应的目标用户（请确认该用户已迁移且邮箱正确）')
            }
            if (options.dryRun) {
                report.passwordResetUsers = 1
            } else {
                const passwordHash = await hashPassword(options.adminPassword)
                const account = await target.findOne(TARGET_TABLES.account, {
                    user_id: existing.id,
                    provider_id: CREDENTIAL_PROVIDER,
                })
                if (account) {
                    await target.update(TARGET_TABLES.account, { id: account.id }, { password: passwordHash })
                } else {
                    await target.insert(TARGET_TABLES.account, {
                        id: `credential-${randomUUID()}`,
                        created_at: new Date().toISOString(),
                        updated_at: new Date().toISOString(),
                        account_id: existing.id,
                        provider_id: CREDENTIAL_PROVIDER,
                        user_id: existing.id,
                        access_token: null,
                        refresh_token: null,
                        id_token: null,
                        access_token_expires_at: null,
                        refresh_token_expires_at: null,
                        scope: null,
                        password: passwordHash,
                    })
                }
                await target.deleteWhere('session', { user_id: existing.id })
                report.passwordResetUsers = 1
            }
        }

        if (inTransaction) {
            await target.commit()
            inTransaction = false
        }
        report.ok = true
    } catch (error) {
        if (inTransaction && target) {
            await target.rollback()
        }
        report.ok = false
        report.errors.push(redactErrorMessage(error instanceof Error ? error.message : error, secrets))
    } finally {
        try {
            await source?.close()
        } catch {
            // 忽略关闭异常
        }
        try {
            await target?.close()
        } catch {
            // 忽略关闭异常
        }
        report.finishedAt = new Date().toISOString()
        report.durationMs = Date.now() - startedAt
        if (options.reportPath) {
            mkdirSync(dirname(options.reportPath), { recursive: true })
            writeFileSync(options.reportPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8')
        }
    }
    return report
}
