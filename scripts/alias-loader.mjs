import { existsSync } from 'node:fs'
import { pathToFileURL, fileURLToPath } from 'node:url'
import { dirname, join, resolve as pathResolve } from 'node:path'

/**
 * ESM Loader：解析 tsconfig 路径别名（@/）与无扩展名的相对导入
 * ts-node/esm 不读取 tsconfig 的 paths 配置，且对无扩展名的绝对/相对路径解析能力有限，
 * 本 loader 将：
 * - `@/xxx` 重写为项目根下的实际文件（探测 .ts 等扩展名）
 * - `./xxx` / `../xxx` 无扩展名相对导入重写为带扩展名的实际文件
 * 仅用于 TypeORM CLI（typeorm-ts-node-esm）等命令行场景，运行时由 Nuxt/Vitest 自行解析。
 *
 * 注意：`@/` 的映射与 tsconfig（extends .nuxt/tsconfig.json）的 paths 配置保持一致
 * （当前为项目根目录），修改 tsconfig paths 时需同步本文件。
 */
const PROJECT_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')

const EXTENSIONS = ['.ts', '.tsx', '.js', '.mjs', '.json']
const INDEX_FILES = ['index.ts', 'index.js']

/**
 * 将无扩展名的模块路径探测为实际文件路径（保留原路径作为兜底）
 * @param {string} base 无扩展名的绝对路径
 * @returns {string} 实际文件绝对路径或原路径
 */
function resolveFile(base) {
    for (const ext of EXTENSIONS) {
        const candidate = `${base}${ext}`
        if (existsSync(candidate)) {
            return candidate
        }
    }
    for (const indexFile of INDEX_FILES) {
        const candidate = join(base, indexFile)
        if (existsSync(candidate)) {
            return candidate
        }
    }
    return base
}

/**
 * Node.js Loader Hooks
 * @param {string} specifier 待解析的模块标识符
 * @param {object} context 解析上下文
 * @param {Function} nextResolve 链中下一个 resolve hook
 */
export function resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('@/')) {
        const resolved = resolveFile(join(PROJECT_ROOT, specifier.slice(2)))
        // 交给后续 loader（ts-node/esm）处理 TS 编译
        return nextResolve(pathToFileURL(resolved).href, context)
    }
    if ((specifier.startsWith('./') || specifier.startsWith('../')) && context.parentURL?.startsWith('file://')) {
        const parentPath = fileURLToPath(context.parentURL)
        const base = pathResolve(dirname(parentPath), specifier)
        const resolved = resolveFile(base)
        if (resolved !== base) {
            return nextResolve(pathToFileURL(resolved).href, context)
        }
    }
    return nextResolve(specifier, context)
}
