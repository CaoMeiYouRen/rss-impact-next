#!/usr/bin/env node
/**
 * S1.4 残留检查：确保源码、配置与依赖中不再存在 PrimeVue / PrimeIcons 残留。
 * 仅扫描代码与配置文件；docs/ 历史记录与 tests/ 夹具不参与扫描。
 */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const ROOTS = [
    'app.vue',
    'nuxt.config.ts',
    'package.json',
    'assets',
    'components',
    'composables',
    'layouts',
    'lib',
    'middleware',
    'pages',
    'plugins',
    'server',
    'utils',
    'tests',
    'scripts',
]
const EXTENSIONS = new Set(['.ts', '.vue', '.css', '.scss', '.json', '.mjs', '.js'])
const PATTERNS = [
    { name: 'primevue import/dependency', re: /\b(?:@?primevue(?:\/[\w-]+)?)\b/i },
    { name: 'PrimeIcons class', re: /\bpi pi-[\w-]+/ },
    { name: 'PrimeVue component class', re: /\bp-(?:button|component|dialog|datatable|inputtext|tag|dropdown|overlay|toast|confirm|paginator|select|inputswitch|focus-ring)\b/ },
    { name: 'PrimeVue CSS variable', re: /--p-[a-z]/i },
    { name: 'PrimeVue tooltip directive', re: /\bv-tooltip\b/ },
]

function walk(target, files) {
    const full = path.join(ROOT, target)
    let stat
    try {
        stat = statSync(full)
    } catch {
        return
    }
    if (stat.isDirectory()) {
        for (const entry of readdirSync(full)) {
            if (entry === 'node_modules' || entry === '.nuxt' || entry === '.output') {
                continue
            }
            walk(path.join(target, entry), files)
        }
        return
    }
    if (EXTENSIONS.has(path.extname(target))) {
        files.push(full)
    }
}

const files = []
for (const root of ROOTS) {
    walk(root, files)
}
const violations = []
for (const file of files) {
    if (file === fileURLToPath(import.meta.url) || file.includes(`${path.sep}scripts${path.sep}quality${path.sep}`)) {
        continue
    }
    const content = readFileSync(file, 'utf-8')
    for (const pattern of PATTERNS) {
        if (pattern.re.test(content)) {
            violations.push(`${path.relative(ROOT, file)}: ${pattern.name}`)
        }
    }
}

if (violations.length > 0) {
    console.error('PrimeVue 残留检查失败：')
    violations.forEach((line) => console.error(`  - ${line}`))
    process.exit(1)
}
console.log(`PrimeVue 残留检查通过（扫描 ${files.length} 个文件）。`)
