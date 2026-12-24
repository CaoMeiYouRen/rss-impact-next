#!/usr/bin/env node
/**
 * 旧库迁移 CLI 入口（用法见 --help 或 docs/usage.md）。
 * 例：pnpm run migrate:legacy -- --source ./data/database.sqlite --target ./.data/rss-impact.db --dry-run --report ./migration-report.json
 */
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { HELP_TEXT, parseCliArgs } from './migrate/cli.mjs'
import { migrateLegacy } from './migrate/runner.mjs'

async function main(argv = process.argv.slice(2)) {
    let parsed
    try {
        parsed = parseCliArgs(argv, process.env)
    } catch (error) {
        console.error(`参数错误: ${error instanceof Error ? error.message : String(error)}`)
        return 2
    }
    if (parsed.help) {
        console.log(HELP_TEXT)
        return 0
    }
    const report = await migrateLegacy(parsed.options)
    const summary = {
        ok: report.ok,
        dryRun: report.dryRun,
        sourceType: report.sourceType,
        targetType: report.targetType,
        durationMs: report.durationMs,
        backupCreated: report.backupCreated,
        passwordResetUsers: report.passwordResetUsers,
        tables: report.tables,
        warnings: report.warnings,
        errors: report.errors,
        reportPath: parsed.options.reportPath ?? null,
    }
    console.log(JSON.stringify(summary, null, 2))
    return report.ok ? 0 : 1
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isMain) {
    main().then((code) => {
        process.exitCode = code
    }).catch((error) => {
        console.error(`迁移失败: ${error instanceof Error ? error.message : String(error)}`)
        process.exitCode = 1
    })
}

export { main }
