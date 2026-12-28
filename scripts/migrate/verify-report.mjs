#!/usr/bin/env node
/**
 * 旧库迁移报告校验器（离线、只读）。
 *
 * 用法：
 *   pnpm run migrate:verify-report -- --report <report.json> --expect dry-run
 *   pnpm run migrate:verify-report -- --report <report.json> --expect apply --require-backup
 *
 * 仅校验迁移 CLI 产出的 JSON 报告结构与账目不变量，不读取数据库、不访问网络、不打印报告中的敏感内容。
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const REQUIRED_REPORT_TABLES = [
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
]

export const VALIDATE_REPORT_HELP_TEXT = `用法: pnpm run migrate:verify-report -- --report <report.json> [选项]

校验 pnpm run migrate:legacy 产出的 JSON 报告（仅本地读取，不连接数据库/网络）：
  --report <path>       迁移报告 JSON 文件路径（必填）
  --expect <mode>       dry-run 或 apply（校验 report.dryRun 是否与预期一致）
  --require-backup      要求 report.backupCreated === true（正式写入前备份已生成）
  --help                显示帮助

校验规则：
  - report.ok === true 且 errors 为空
  - 各表 read === inserted + skippedExisting + skippedInvalid（非负整数）
  - 必需表均存在且包含统计字段；warnings.counts 为非负整数
  - 退出码：0 通过；1 校验失败；2 参数或读取错误
`

function isNonNegativeInteger(value) {
    return Number.isInteger(value) && value >= 0
}

function isPlainObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/**
 * 校验迁移报告结构与账目不变量（纯函数）。
 *
 * @param {unknown} report 迁移报告对象
 * @param {{ expectMode?: 'dry-run' | 'apply', requireBackup?: boolean }} [options]
 */
export function verifyMigrationReport(report, options = {}) {
    const errors = []
    if (!isPlainObject(report)) {
        return { ok: false, errors: ['报告不是有效的 JSON 对象'], summary: null }
    }
    if (report.ok !== true) {
        errors.push('report.ok 必须为 true（迁移未成功）')
    }
    if (!Array.isArray(report.errors)) {
        errors.push('report.errors 必须为数组')
    } else if (report.errors.length > 0) {
        errors.push(`report.errors 非空（${report.errors.length} 项）`)
    }
    if (typeof report.dryRun !== 'boolean') {
        errors.push('report.dryRun 必须为布尔值')
    } else if (options.expectMode === 'dry-run' && report.dryRun !== true) {
        errors.push('report.dryRun 应为 true（--expect dry-run）')
    } else if (options.expectMode === 'apply' && report.dryRun !== false) {
        errors.push('report.dryRun 应为 false（--expect apply）')
    }
    if (typeof report.backupCreated !== 'boolean') {
        errors.push('report.backupCreated 必须为布尔值')
    } else if (options.requireBackup && report.backupCreated !== true) {
        errors.push('require-backup：report.backupCreated 必须为 true')
    }
    if (!isNonNegativeInteger(report.passwordResetUsers)) {
        errors.push('report.passwordResetUsers 必须为非负整数')
    }

    let totalRead = 0
    let totalInserted = 0
    let totalExisting = 0
    let totalInvalid = 0
    let checkedTables = 0

    if (!isPlainObject(report.tables)) {
        errors.push('report.tables 必须为对象')
    } else {
        for (const table of REQUIRED_REPORT_TABLES) {
            if (!Object.prototype.hasOwnProperty.call(report.tables, table)) {
                errors.push(`report.tables 缺少必需表: ${table}`)
            }
        }
        let tableIndex = 0
        for (const [table, stats] of Object.entries(report.tables)) {
            const isKnownTable = REQUIRED_REPORT_TABLES.includes(table)
            const label = isKnownTable ? `report.tables.${table}` : `report.tables 第 ${tableIndex + 1} 项`
            tableIndex += 1
            if (!isPlainObject(stats)) {
                errors.push(`${label} 必须为对象`)
                continue
            }
            const fields = ['read', 'inserted', 'skippedExisting', 'skippedInvalid']
            let valid = true
            for (const field of fields) {
                if (!isNonNegativeInteger(stats[field])) {
                    errors.push(`${label}.${field} 必须为非负整数`)
                    valid = false
                }
            }
            if (!valid) {
                continue
            }
            const expectedRead = stats.inserted + stats.skippedExisting + stats.skippedInvalid
            if (stats.read !== expectedRead) {
                errors.push(`${label} 账目不平: read=${stats.read}，inserted+skippedExisting+skippedInvalid=${expectedRead}`)
            }
            checkedTables += 1
            totalRead += stats.read
            totalInserted += stats.inserted
            totalExisting += stats.skippedExisting
            totalInvalid += stats.skippedInvalid
        }
    }

    let warningsTotal = 0
    if (!isPlainObject(report.warnings)) {
        errors.push('report.warnings 必须为对象')
    } else {
        if (!isPlainObject(report.warnings.counts)) {
            errors.push('report.warnings.counts 必须为对象')
        } else {
            let warningIndex = 0
            for (const count of Object.values(report.warnings.counts)) {
                warningIndex += 1
                if (!isNonNegativeInteger(count)) {
                    errors.push(`report.warnings.counts 第 ${warningIndex} 项必须为非负整数`)
                    continue
                }
                warningsTotal += count
            }
        }
        if (!Array.isArray(report.warnings.samples)) {
            errors.push('report.warnings.samples 必须为数组')
        }
    }

    return {
        ok: errors.length === 0,
        errors,
        summary: {
            dryRun: report.dryRun === true,
            backupCreated: report.backupCreated === true,
            checkedTables,
            totalRead,
            totalInserted,
            totalExisting,
            totalInvalid,
            warningsTotal,
        },
    }
}

function parseArgs(argv) {
    const options = { reportPath: null, expectMode: undefined, requireBackup: false, help: false }
    for (let index = 0; index < argv.length; index += 1) {
        const arg = argv[index]
        if (arg === '--') {
            // pnpm run <script> -- ... 会保留参数分隔符；忽略之
            continue
        }
        if (arg === '--help' || arg === '-h') {
            options.help = true
            continue
        }
        if (arg === '--require-backup') {
            options.requireBackup = true
            continue
        }
        if (arg === '--report' || arg === '--expect') {
            const value = argv[index + 1]
            if (value === undefined || value.startsWith('--')) {
                throw new Error(`选项 ${arg} 缺少取值`)
            }
            index += 1
            if (arg === '--report') {
                options.reportPath = value
            } else if (value === 'dry-run' || value === 'apply') {
                options.expectMode = value
            } else {
                throw new Error('--expect 仅支持 dry-run 或 apply')
            }
            continue
        }
        throw new Error(`未知选项: ${arg}`)
    }
    if (!options.help && !options.reportPath) {
        throw new Error('缺少必需参数 --report <report.json>')
    }
    return options
}

export function main(argv = process.argv.slice(2)) {
    let args
    try {
        args = parseArgs(argv)
    } catch (error) {
        console.error(`参数错误: ${error instanceof Error ? error.message : String(error)}`)
        return 2
    }
    if (args.help) {
        console.log(VALIDATE_REPORT_HELP_TEXT)
        return 0
    }
    let report
    try {
        report = JSON.parse(readFileSync(args.reportPath, 'utf8'))
    } catch (error) {
        console.error(`读取报告失败: ${error instanceof Error ? error.message : String(error)}`)
        return 2
    }
    const result = verifyMigrationReport(report, {
        expectMode: args.expectMode,
        requireBackup: args.requireBackup,
    })
    console.log(JSON.stringify({ reportPath: args.reportPath, ...result }, null, 2))
    return result.ok ? 0 : 1
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isMain) {
    process.exitCode = main()
}

export { parseArgs }
