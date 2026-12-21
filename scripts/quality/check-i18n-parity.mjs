#!/usr/bin/env node
/**
 * i18n 词条一致性检查：校验 locale registry 与 locale 目录一致，且各语言 JSON 模块、key 集合与值完全对齐且无空值。
 */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const LOCALES_DIR = path.join(ROOT, 'i18n', 'locales')

function flatten(value, prefix = '') {
    if (typeof value !== 'object' || value === null) {
        return { [prefix]: value }
    }
    return Object.entries(value).reduce((acc, [key, child]) => {
        const next = prefix ? `${prefix}.${key}` : key
        return { ...acc, ...flatten(child, next) }
    }, {})
}

const registrySource = readFileSync(path.join(ROOT, 'i18n', 'config', 'locale-registry.ts'), 'utf-8')
const localeCodesMatch = /LOCALE_CODES\s*=\s*\[([^\]]+)\]/.exec(registrySource)
const moduleNamesMatch = /LOCALE_MESSAGE_MODULES\s*=\s*\[([^\]]+)\]/.exec(registrySource)
if (!localeCodesMatch || !moduleNamesMatch) {
    console.error('i18n 一致性检查失败：无法从 locale-registry 读取 LOCALE_CODES / LOCALE_MESSAGE_MODULES')
    process.exit(1)
}
const parseQuoted = (value) => [...value.matchAll(/['"]([^'"]+)['"]/g)].map((match) => match[1])
const registryLocales = parseQuoted(localeCodesMatch[1]).sort()
const registryModules = parseQuoted(moduleNamesMatch[1]).sort()

const locales = readdirSync(LOCALES_DIR).filter((entry) => statSync(path.join(LOCALES_DIR, entry)).isDirectory()).sort()
if (JSON.stringify(locales) !== JSON.stringify(registryLocales)) {
    console.error(`i18n 一致性检查失败：locale 目录 ${locales.join(',')} 与 registry ${registryLocales.join(',')} 不一致`)
    process.exit(1)
}
if (locales.length < 2) {
    console.error('i18n 一致性检查失败：至少需要两个 locale。')
    process.exit(1)
}

const data = {}
for (const locale of locales) {
    const dir = path.join(LOCALES_DIR, locale)
    const files = readdirSync(dir).filter((file) => file.endsWith('.json')).sort()
    const fileModules = files.map((file) => file.replace(/\.json$/, '')).sort()
    if (JSON.stringify(fileModules) !== JSON.stringify(registryModules)) {
        console.error(`i18n 一致性检查失败：${locale} 模块 ${fileModules.join(',')} 与 registry ${registryModules.join(',')} 不一致`)
        process.exit(1)
    }
    const messages = {}
    for (const file of files) {
        const json = JSON.parse(readFileSync(path.join(dir, file), 'utf-8'))
        const flat = flatten(json)
        for (const [key, value] of Object.entries(flat)) {
            if (messages[key] !== undefined) {
                console.error(`i18n 一致性检查失败：${locale} 重复 key ${key}（${file}）`)
                process.exit(1)
            }
            if (typeof value !== 'string' || !value.trim()) {
                console.error(`i18n 一致性检查失败：${locale} key ${key} 为空或非字符串`)
                process.exit(1)
            }
            messages[key] = value
        }
    }
    data[locale] = messages
}

const reference = locales[0]
const referenceKeys = Object.keys(data[reference]).sort()
let ok = true
for (const locale of locales.slice(1)) {
    const keys = Object.keys(data[locale]).sort()
    const missing = referenceKeys.filter((key) => !(key in data[locale]))
    const extra = keys.filter((key) => !(key in data[reference]))
    if (missing.length || extra.length) {
        ok = false
        console.error(`i18n 一致性检查失败：${locale} 相对 ${reference} 缺少 ${missing.length} 个 key，多出 ${extra.length} 个 key`)
        if (missing.length) {
            console.error(`  缺少: ${missing.slice(0, 10).join(', ')}`)
        }
        if (extra.length) {
            console.error(`  多出: ${extra.slice(0, 10).join(', ')}`)
        }
    }
}
if (!ok) {
    process.exit(1)
}
console.log(`i18n 一致性检查通过：${locales.length} 个 locale，${referenceKeys.length} 个 key 完全对齐。`)
