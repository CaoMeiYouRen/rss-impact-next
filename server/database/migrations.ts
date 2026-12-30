import { InitialSchema1786791415173 } from '@/server/migrations/1786791415173-InitialSchema'
import { AddHookCustomQuerySchema1797907200000 } from '@/server/migrations/1797907200000-AddHookCustomQuerySchema'
import { AddVerificationTable1797993600000 } from '@/server/migrations/1797993600000-AddVerificationTable'
import { AddArticleFullTextFields1800000000000 } from '@/server/migrations/1800000000000-AddArticleFullTextFields'

/**
 * 静态迁移清单（供 Nitro 构建后的 `.output` 单文件运行环境使用）。
 * 源码环境仍通过 server/migrations 目录自动发现新迁移；新增迁移时需同步更新此清单以覆盖生产单文件产物。
 */
export const bundledMigrations = [
    InitialSchema1786791415173,
    AddHookCustomQuerySchema1797907200000,
    AddVerificationTable1797993600000,
    AddArticleFullTextFields1800000000000,
]
