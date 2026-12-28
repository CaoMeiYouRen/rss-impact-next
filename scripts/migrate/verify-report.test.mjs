import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { afterEach, describe, expect, it } from 'vitest'
import { REQUIRED_REPORT_TABLES, main, verifyMigrationReport } from './verify-report.mjs'

const SCRIPT_PATH = path.resolve('scripts/migrate/verify-report.mjs')

function emptyTables() {
    return Object.fromEntries(REQUIRED_REPORT_TABLES.map((table) => [
        table,
        { read: 0, inserted: 0, skippedExisting: 0, skippedInvalid: 0 },
    ]))
}

function createReport(overrides = {}) {
    const tables = emptyTables()
    tables.user = { read: 4, inserted: 3, skippedExisting: 0, skippedInvalid: 1 }
    tables.feed = { read: 3, inserted: 3, skippedExisting: 0, skippedInvalid: 0 }
    return {
        ok: true,
        dryRun: true,
        backupCreated: false,
        tables,
        warnings: { counts: { demo_user_skipped: 1 }, samples: [] },
        errors: [],
        passwordResetUsers: 0,
        ...overrides,
    }
}

let tempDir

afterEach(() => {
    if (tempDir) {
        rmSync(tempDir, { recursive: true, force: true })
        tempDir = undefined
    }
})

describe('verifyMigrationReport', () => {
    it('通过合法的 dry-run 报告并汇总账目', () => {
        const result = verifyMigrationReport(createReport(), { expectMode: 'dry-run' })
        expect(result.ok).toBe(true)
        expect(result.errors).toEqual([])
        expect(result.summary).toMatchObject({
            dryRun: true,
            backupCreated: false,
            checkedTables: REQUIRED_REPORT_TABLES.length,
            totalRead: 7,
            totalInserted: 6,
            totalExisting: 0,
            totalInvalid: 1,
            warningsTotal: 1,
        })
    })

    it('通过带备份的 apply 报告，require-backup 生效', () => {
        const report = createReport({ dryRun: false, backupCreated: true })
        expect(verifyMigrationReport(report, { expectMode: 'apply', requireBackup: true }).ok).toBe(true)
        const missingBackup = verifyMigrationReport(createReport({ dryRun: false, backupCreated: false }), { requireBackup: true })
        expect(missingBackup.ok).toBe(false)
        expect(missingBackup.errors.join('\n')).toContain('backupCreated')
    })

    it('拒绝未成功、含错误或模式不符的报告', () => {
        expect(verifyMigrationReport(createReport({ ok: false })).ok).toBe(false)
        expect(verifyMigrationReport(createReport({ errors: ['boom'] })).errors.join('\n')).toContain('report.errors 非空')
        const wrongMode = verifyMigrationReport(createReport(), { expectMode: 'apply' })
        expect(wrongMode.ok).toBe(false)
        expect(wrongMode.errors.join('\n')).toContain('report.dryRun 应为 false')
    })

    it('拒绝账目不平、缺表或非法统计值', () => {
        const unbalanced = createReport()
        unbalanced.tables.user = { read: 4, inserted: 2, skippedExisting: 0, skippedInvalid: 1 }
        const result = verifyMigrationReport(unbalanced)
        expect(result.ok).toBe(false)
        expect(result.errors.join('\n')).toContain('账目不平')

        const missing = createReport()
        delete missing.tables.article
        expect(verifyMigrationReport(missing).errors.join('\n')).toContain('缺少必需表: article')

        const invalid = createReport()
        invalid.tables.feed = { read: 1, inserted: -1, skippedExisting: 0, skippedInvalid: 0 }
        expect(verifyMigrationReport(invalid).ok).toBe(false)
        const missingReset = createReport()
        delete missingReset.passwordResetUsers
        expect(verifyMigrationReport(missingReset).errors.join('\n')).toContain('passwordResetUsers')

        const badWarnings = createReport({ warnings: { counts: { bad: -1 }, samples: [] } })
        expect(verifyMigrationReport(badWarnings).ok).toBe(false)
        expect(verifyMigrationReport(badWarnings).errors.join('\n')).not.toContain('bad')

        const weirdKeys = createReport()
        weirdKeys.tables['secret-table-name'] = { read: 1, inserted: 0, skippedExisting: 0, skippedInvalid: 0 }
        weirdKeys.warnings.counts['secret-reason-name'] = -1
        const weirdResult = verifyMigrationReport(weirdKeys)
        expect(weirdResult.ok).toBe(false)
        expect(weirdResult.errors.join('\n')).not.toContain('secret-table-name')
        expect(weirdResult.errors.join('\n')).not.toContain('secret-reason-name')
    })

    it('拒绝非对象报告', () => {
        expect(verifyMigrationReport(null).ok).toBe(false)
        expect(verifyMigrationReport([]).ok).toBe(false)
        expect(verifyMigrationReport('x').ok).toBe(false)
    })
})

describe('verify-report CLI', () => {
    it('help/参数错误/读取失败返回预期退出码', () => {
        expect(main(['--help'])).toBe(0)
        expect(main([])).toBe(2)
        expect(main(['--report', '/nonexistent/report.json'])).toBe(2)
        expect(main(['--report', 'x', '--expect', 'bad'])).toBe(2)
    })

    it('兼容 pnpm 参数分隔符 --', () => {
        expect(main(['--', '--help'])).toBe(0)
        tempDir = mkdtempSync(path.join(tmpdir(), 'rss-verify-report-sep-'))
        const validFile = path.join(tempDir, 'valid.json')
        writeFileSync(validFile, JSON.stringify(createReport()))
        const result = spawnSync(process.execPath, [SCRIPT_PATH, '--', '--report', validFile, '--expect', 'dry-run'], { encoding: 'utf8' })
        expect(result.status).toBe(0)
        expect(JSON.parse(result.stdout).ok).toBe(true)
    })

    it('校验通过返回 0，失败返回 1，且不输出敏感原文', () => {
        tempDir = mkdtempSync(path.join(tmpdir(), 'rss-verify-report-'))
        const validFile = path.join(tempDir, 'valid.json')
        writeFileSync(validFile, JSON.stringify(createReport()))
        const okResult = spawnSync(process.execPath, [SCRIPT_PATH, '--report', validFile, '--expect', 'dry-run'], { encoding: 'utf8' })
        expect(okResult.status).toBe(0)
        expect(JSON.parse(okResult.stdout).ok).toBe(true)

        const badFile = path.join(tempDir, 'bad.json')
        const badReport = createReport({ errors: ['database password secret-value leaked'] })
        writeFileSync(badFile, JSON.stringify(badReport))
        const badResult = spawnSync(process.execPath, [SCRIPT_PATH, '--report', badFile], { encoding: 'utf8' })
        expect(badResult.status).toBe(1)
        expect(badResult.stdout).not.toContain('secret-value')
        expect(badResult.stderr).not.toContain('secret-value')
    })
})
