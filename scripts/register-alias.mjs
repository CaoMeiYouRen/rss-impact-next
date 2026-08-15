import { register } from 'node:module'

/**
 * 注册路径别名 loader。
 * 用法：node --import ./scripts/register-alias.mjs <cli>
 * 与 typeorm-ts-node-esm 组合时通过 NODE_OPTIONS 透传给其子进程。
 */
register('./alias-loader.mjs', import.meta.url)
