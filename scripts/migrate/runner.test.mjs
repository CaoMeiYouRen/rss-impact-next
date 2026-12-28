import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import Database from 'better-sqlite3'
import { verifyPassword } from 'better-auth/crypto'
import { DataSource } from 'typeorm'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { migrateLegacy, redactErrorMessage } from './runner.mjs'
import { verifyMigrationReport } from './verify-report.mjs'
import { bundledMigrations } from '@/server/database/migrations'

const FIXTURE_DIR = path.resolve('tests/fixtures/legacy-db')
const CLI_PATH = path.resolve('scripts/migrate-legacy.mjs')

function sha256(file) {
    return createHash('sha256').update(readFileSync(file)).digest('hex')
}

function createLegacyDb(file, withData = true) {
    const db = new Database(file)
    db.exec(readFileSync(path.join(FIXTURE_DIR, 'legacy-schema.sql'), 'utf8'))
    if (withData) {
        db.exec(readFileSync(path.join(FIXTURE_DIR, 'legacy-data.sql'), 'utf8'))
    }
    db.close()
}

async function createMigratedTarget(file) {
    const dataSource = new DataSource({
        type: 'better-sqlite3',
        database: file,
        migrations: bundledMigrations,
        migrationsRun: true,
        synchronize: false,
    })
    await dataSource.initialize()
    await dataSource.destroy()
}

function queryAll(file, sql, params = []) {
    const db = new Database(file, { readonly: true })
    try {
        return db.prepare(sql).all(...params)
    } finally {
        db.close()
    }
}

function queryOne(file, sql, params = []) {
    return queryAll(file, sql, params)[0]
}

describe('旧库迁移执行器（SQLite → SQLite）', () => {
    let dir
    let sourceFile
    let targetFile

    beforeEach(async () => {
        dir = mkdtempSync(path.join(tmpdir(), 'rss-migrate-'))
        sourceFile = path.join(dir, 'legacy.sqlite')
        targetFile = path.join(dir, 'target.sqlite')
        createLegacyDb(sourceFile)
        await createMigratedTarget(targetFile)
    })

    afterEach(() => {
        rmSync(dir, { recursive: true, force: true })
    })

    it('dry-run 不写目标、不改源库，并报告预期写入与告警', async () => {
        const sourceHash = sha256(sourceFile)
        const targetHash = sha256(targetFile)
        const reportFile = path.join(dir, 'report.json')
        const report = await migrateLegacy({
            source: sourceFile,
            target: targetFile,
            dryRun: true,
            reportPath: reportFile,
        })
        expect(report.ok).toBe(true)
        expect(report.dryRun).toBe(true)
        expect(sha256(sourceFile)).toBe(sourceHash)
        expect(sha256(targetFile)).toBe(targetHash)
        expect(report.tables.user).toEqual({ read: 4, inserted: 3, skippedExisting: 0, skippedInvalid: 1 })
        expect(report.tables.proxy_config).toEqual({ read: 2, inserted: 1, skippedExisting: 0, skippedInvalid: 1 })
        expect(report.tables.category).toEqual({ read: 4, inserted: 3, skippedExisting: 0, skippedInvalid: 1 })
        expect(report.tables.feed.inserted).toBe(3)
        expect(report.tables.article.inserted).toBe(3)
        expect(report.tables.hook).toEqual({ read: 4, inserted: 3, skippedExisting: 0, skippedInvalid: 1 })
        expect(report.tables.custom_query.inserted).toBe(4)
        expect(report.tables.feed_hooks.inserted).toBe(2)
        expect(report.tables.feed_hooks.skippedInvalid).toBe(2)
        expect(report.tables.category_custom_queries.inserted).toBe(1)
        expect(report.tables.feed_custom_queries.inserted).toBe(1)
        expect(report.tables.hook_log.inserted).toBe(3)
        expect(report.tables.hook_log_articles.inserted).toBe(2)
        expect(report.warnings.counts.demo_user_skipped).toBe(1)
        expect(report.warnings.counts.category_missing_user).toBe(1)
        expect(report.warnings.counts.proxy_credentials_require_manual_setup).toBe(1)
        expect(report.warnings.counts.auth0_account_migrated).toBe(1)
        expect(report.warnings.counts.legacy_access_token_not_migrated).toBe(2)
        expect(report.warnings.counts.custom_query_missing_key_generated).toBe(1)
        expect(report.warnings.counts.custom_query_duplicate_key_regenerated).toBe(1)
        expect(JSON.parse(readFileSync(reportFile, 'utf8'))).toEqual(report)
        expect(queryOne(targetFile, 'SELECT COUNT(*) AS count FROM "user"').count).toBe(0)
        expect(JSON.stringify(report)).not.toContain('legacyBcrypt')
        expect(JSON.stringify(report)).not.toContain('legacy-secret')
        expect(verifyMigrationReport(report, { expectMode: 'dry-run' }).ok).toBe(true)
    })

    it('正式迁移：保留 ID/CustomQuery key、映射关联/脱敏日志、备份并可幂等重跑', async () => {
        const sourceHash = sha256(sourceFile)
        const backupFile = path.join(dir, 'backup', 'target-before.sqlite')
        const report = await migrateLegacy({
            source: sourceFile,
            target: targetFile,
            backup: backupFile,
        })
        expect(report.ok).toBe(true)
        expect(report.backupCreated).toBe(true)
        expect(existsSync(backupFile)).toBe(true)
        expect(verifyMigrationReport(report, { expectMode: 'apply', requireBackup: true }).ok).toBe(true)
        expect(sha256(sourceFile)).toBe(sourceHash)

        const users = queryAll(targetFile, 'SELECT id, email, name, role, email_verified, image, password FROM "user" ORDER BY id')
        expect(users).toEqual([
            { id: '1', email: 'admin@example.com', name: 'admin', role: 'admin', email_verified: 1, image: 'https://example.com/avatar.png', password: null },
            { id: '2', email: 'alice@example.com', name: 'alice', role: 'user', email_verified: 0, image: null, password: null },
            { id: '4', email: 'bob@example.com', name: 'bob', role: 'user', email_verified: 0, image: null, password: null },
        ])
        const auth0Account = queryOne(targetFile, 'SELECT provider_id, account_id, user_id, password FROM account WHERE user_id = ?', ['2'])
        expect(auth0Account).toEqual({ provider_id: 'auth0', account_id: 'auth0|alice', user_id: '2', password: null })
        expect(queryAll(targetFile, 'SELECT provider_id FROM account WHERE user_id = ?', ['1'])).toEqual([])

        const proxies = queryAll(targetFile, 'SELECT id, user_id, name, url FROM proxy_config ORDER BY id')
        expect(proxies).toEqual([{ id: '20', user_id: '2', name: 'Local Proxy', url: 'http://127.0.0.1:7890' }])

        const feeds = queryAll(targetFile, 'SELECT id, user_id, category_id, proxy_config_id, cron, is_enabled, is_full_text, max_retries FROM feed ORDER BY id')
        expect(feeds).toEqual([
            { id: '30', user_id: '2', category_id: '10', proxy_config_id: '20', cron: 'EVERY_30_MINUTES', is_enabled: 1, is_full_text: 1, max_retries: 2 },
            { id: '31', user_id: '2', category_id: null, proxy_config_id: null, cron: 'EVERY_10_MINUTES', is_enabled: 0, is_full_text: 0, max_retries: 0 },
            { id: '32', user_id: '1', category_id: '12', proxy_config_id: null, cron: 'EVERY_10_MINUTES', is_enabled: 1, is_full_text: 0, max_retries: 1 },
        ])
        const article41 = queryOne(targetFile, 'SELECT feed_id, categories, is_read FROM article WHERE id = ?', ['41'])
        expect(article41).toEqual({ feed_id: null, categories: '[]', is_read: 0 })
        const article40 = queryOne(targetFile, 'SELECT feed_id, categories, enclosure_url, enclosure_length FROM article WHERE id = ?', ['40'])
        expect(article40).toEqual({ feed_id: '30', categories: '["tag1","tag2"]', enclosure_url: 'https://example.com/file.torrent', enclosure_length: 1024 })

        const hooks = queryAll(targetFile, 'SELECT id, type, config, is_reversed, proxy_config_id FROM hook ORDER BY id')
        expect(hooks.map((hook) => hook.id)).toEqual(['50', '52', '53'])
        expect(JSON.parse(hooks[0].config)).toMatchObject({ url: 'https://example.com/hook', headers: { Authorization: 'Bearer legacy-secret' } })
        expect(JSON.parse(hooks[1].config)).toEqual({})
        expect(hooks[2]).toMatchObject({ type: 'regular', is_reversed: 1, proxy_config_id: null })

        expect(queryAll(targetFile, 'SELECT feed_id, hook_id FROM feed_hooks ORDER BY feed_id, hook_id')).toEqual([
            { feed_id: '30', hook_id: '50' },
            { feed_id: '32', hook_id: '53' },
        ])

        const queries = queryAll(targetFile, 'SELECT id, name, scope, format, key, use_ai_summary, append_ai_summary FROM custom_query ORDER BY id')
        expect(queries.map((query) => ({ id: query.id, scope: query.scope, format: query.format }))).toEqual([
            { id: '60', scope: 'all', format: 'rss2.0' },
            { id: '61', scope: 'category', format: 'atom' },
            { id: '62', scope: 'all', format: 'rss2.0' },
            { id: '63', scope: 'feed', format: 'json' },
        ])
        expect(queries[0].key).toBe('custom-query-key:legacy-key-60')
        expect(queries[1].key).toBe('custom-query-key:legacy-key-61')
        expect(queries[2].key).toMatch(/^custom-query-key:/)
        expect(queries[3].key).toMatch(/^custom-query-key:/)
        expect(queries[3].key).not.toBe(queries[0].key)
        expect(queries[1].use_ai_summary).toBe(1)
        expect(queries[3].append_ai_summary).toBe(1)
        expect(queryAll(targetFile, 'SELECT custom_query_id, category_id FROM category_custom_queries')).toEqual([{ custom_query_id: '61', category_id: '10' }])
        expect(queryAll(targetFile, 'SELECT custom_query_id, feed_id FROM feed_custom_queries')).toEqual([{ custom_query_id: '60', feed_id: '30' }])

        const resources = queryAll(targetFile, 'SELECT id, status FROM resource ORDER BY id')
        expect(resources).toEqual([
            { id: '70', status: 'success' },
            { id: '71', status: 'unknown' },
            { id: '72', status: 'fail' },
        ])
        expect(queryAll(targetFile, 'SELECT id, date, article_count FROM daily_count ORDER BY id')).toEqual([
            { id: '80', date: '2024-08-01', article_count: 3 },
            { id: '81', date: '2024-08-02', article_count: 0 },
        ])

        const logs = queryAll(targetFile, 'SELECT id, hook_id, feed_id, type, status, data, headers, retry_count FROM hook_log ORDER BY id')
        expect(logs.map((log) => ({ id: log.id, hook_id: log.hook_id, feed_id: log.feed_id, status: log.status, retry_count: log.retry_count }))).toEqual([
            { id: '90', hook_id: '50', feed_id: '30', status: 'success', retry_count: 0 },
            { id: '91', hook_id: null, feed_id: null, status: 'unknown', retry_count: 0 },
            { id: '92', hook_id: '53', feed_id: '32', status: 'fail', retry_count: 0 },
        ])
        expect(JSON.parse(logs[0].data)).toEqual({ ok: true, token: '[REDACTED]' })
        expect(JSON.parse(logs[0].headers)).toEqual({ Authorization: '[REDACTED]', 'X-Keep': 'yes' })
        expect(logs[1].data).toBeNull()
        expect(logs[1].headers).toBeNull()
        expect(queryAll(targetFile, 'SELECT hook_log_id, article_id FROM hook_log_articles ORDER BY hook_log_id, article_id')).toEqual([
            { hook_log_id: '90', article_id: '40' },
            { hook_log_id: '92', article_id: '42' },
        ])

        // 幂等重跑：全部跳过已存在，不改变已生成 key
        const generatedKeys = queries.map((query) => query.key)
        const second = await migrateLegacy({ source: sourceFile, target: targetFile })
        expect(second.ok).toBe(true)
        for (const [key, stats] of Object.entries(second.tables)) {
            if (key === 'account') {
                continue
            }
            expect(stats.inserted, key).toBe(0)
            expect(stats.skippedExisting + stats.skippedInvalid, key).toBe(stats.read)
        }
        expect(second.tables.user.skippedExisting).toBe(3)
        expect(second.warnings.counts.custom_query_missing_key_generated).toBeUndefined()
        expect(second.warnings.counts.custom_query_duplicate_key_regenerated).toBeUndefined()
        expect(second.tables.feed_hooks.skippedExisting).toBe(2)
        expect(queryAll(targetFile, 'SELECT key FROM custom_query ORDER BY id').map((query) => query.key)).toEqual(generatedKeys)
    })

    it('可选管理员密码引导：创建 credential 账户（Better-Auth 兼容哈希）并清理会话', async () => {
        const report = await migrateLegacy({
            source: sourceFile,
            target: targetFile,
            adminEmail: 'admin@example.com',
            adminPassword: 'newpassword123',
        })
        expect(report.ok).toBe(true)
        expect(report.passwordResetUsers).toBe(1)
        const account = queryOne(targetFile, 'SELECT provider_id, account_id, user_id, password FROM account WHERE user_id = ? AND provider_id = ?', ['1', 'credential'])
        expect(account.account_id).toBe('1')
        expect(account.password).not.toBe('newpassword123')
        expect(await verifyPassword({ hash: account.password, password: 'newpassword123' })).toBe(true)
        expect(JSON.stringify(report)).not.toContain('newpassword123')

        // dry-run 不写入密码
        const target2 = path.join(dir, 'target2.sqlite')
        await createMigratedTarget(target2)
        const dryReport = await migrateLegacy({
            source: sourceFile,
            target: target2,
            dryRun: true,
            adminEmail: 'admin@example.com',
            adminPassword: 'newpassword123',
        })
        expect(dryReport.ok).toBe(true)
        expect(dryReport.passwordResetUsers).toBe(1)
        expect(queryAll(target2, 'SELECT id FROM account')).toEqual([])
    })

    it('错误与边界：目标未迁移、缺少源表、非法参数均返回失败报告且不泄露密码', async () => {
        const emptyTarget = path.join(dir, 'empty.sqlite')
        new Database(emptyTarget).close()
        const notMigrated = await migrateLegacy({ source: sourceFile, target: emptyTarget })
        expect(notMigrated.ok).toBe(false)
        expect(notMigrated.errors[0]).toContain('目标库缺少表')

        const wrongSource = path.join(dir, 'wrong.sqlite')
        new Database(wrongSource).close()
        const badSource = await migrateLegacy({ source: wrongSource, target: targetFile })
        expect(badSource.ok).toBe(false)
        expect(badSource.errors[0]).toContain('user')

        const noPassword = await migrateLegacy({ source: sourceFile, target: targetFile, adminEmail: 'admin@example.com', adminPassword: '123' })
        expect(noPassword.ok).toBe(false)
        expect(noPassword.errors[0]).toContain('MIGRATION_ADMIN_PASSWORD')

        const badBackup = await migrateLegacy({ source: sourceFile, target: targetFile, backup: path.join(dir, 'b.sqlite'), targetType: 'postgres', targetHost: '127.0.0.1' })
        expect(badBackup.ok).toBe(false)
        expect(badBackup.errors[0]).toContain('--backup')

        const missingSource = await migrateLegacy({ source: path.join(dir, 'nope.sqlite'), target: targetFile })
        expect(missingSource.ok).toBe(false)
    })

    it('安全边界：拒绝源/目标同库、非法 auth0 providerId、敏感错误脱敏', async () => {
        const same = await migrateLegacy({ source: sourceFile, target: sourceFile, dryRun: true })
        expect(same.ok).toBe(false)
        expect(same.errors[0]).toContain('不能是同一个 SQLite 文件')

        const badProvider = await migrateLegacy({ source: sourceFile, target: targetFile, auth0ProviderId: 'credential' })
        expect(badProvider.ok).toBe(false)
        expect(badProvider.errors[0]).toContain('--auth0-provider-id')

        const badBackup = await migrateLegacy({ source: sourceFile, target: targetFile, backup: targetFile })
        expect(badBackup.ok).toBe(false)
        expect(badBackup.errors[0]).toContain('--backup')

        const redacted = redactErrorMessage('duplicate key value violates unique constraint: Key (email)=(alice@example.com) value \'secret-value\'', ['secret-value'])
        expect(redacted).not.toContain('alice@example.com')
        expect(redacted).not.toContain('secret-value')
    })

    it('CLI：--help、非法参数与 dry-run 报告输出', async () => {
        const help = spawnSync(process.execPath, [CLI_PATH, '--help'], { encoding: 'utf8' })
        expect(help.status).toBe(0)
        expect(help.stdout).toContain('用法: pnpm run migrate:legacy')

        const pnpmStyleHelp = spawnSync(process.execPath, [CLI_PATH, '--', '--help'], { encoding: 'utf8' })
        expect(pnpmStyleHelp.status).toBe(0)
        expect(pnpmStyleHelp.stdout).toContain('用法: pnpm run migrate:legacy')

        const bad = spawnSync(process.execPath, [CLI_PATH, '--unknown'], { encoding: 'utf8' })
        expect(bad.status).toBe(2)

        const reportFile = path.join(dir, 'cli-report.json')
        const cli = spawnSync(process.execPath, [
            CLI_PATH,
            '--source', sourceFile,
            '--target', targetFile,
            '--dry-run',
            '--report', reportFile,
        ], { encoding: 'utf8' })
        expect(cli.status).toBe(0)
        const summary = JSON.parse(cli.stdout)
        expect(summary.ok).toBe(true)
        expect(summary.dryRun).toBe(true)
        expect(summary.reportPath).toBe(reportFile)
        expect(JSON.parse(readFileSync(reportFile, 'utf8')).tables.user.inserted).toBe(3)
    })
})
