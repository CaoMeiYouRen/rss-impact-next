# 生产旧库迁移 Runbook

> 适用版本：rss-impact-next 阶段 3C 迁移 CLI（`scripts/migrate-legacy.mjs`，`pnpm run migrate:legacy`）
> 状态：**准备文档与本地演练步骤**；首次发布已按用户 2026-12-29 裁定暂缓。**未经用户明确授权，不连接/修改生产库、不执行真实生产迁移、不读取真实凭据。**
> 关联：[使用说明 §5](../usage.md)、[迁移方案](../plan/migration.md)、[数据库设计 §10](../design/database.md)、[凭据准备 Runbook](./credentials-runbook.md)。

## 1. 范围与原则

- 迁移方向：旧版 `rss-impact-server` 数据库（SQLite / MySQL / PostgreSQL）→ 已执行新版迁移的 rss-impact-next 目标库；旧实例数据库保持只读回退能力。
- 源库只读；目标写入参数化 + 事务；旧数值 ID 以字符串保留；旧 `CustomQuery.id/key` 原样保留；旧 `HookLog` 数据递归脱敏；旧 `accessToken`、demo 用户、含内嵌凭据的代理 URL 不迁移并在报告计数。
- 旧 bcrypt 密码哈希不迁移；通过 `--admin-email` + `MIGRATION_ADMIN_PASSWORD`（≥8 字符）为管理员引导新密码，其余用户由管理端重置。
- 任何真实生产操作前必须完成本 runbook 的前置检查、备份、演练与用户授权；凭据与密钥准备见 [凭据准备 Runbook](./credentials-runbook.md)。

## 2. 角色与前置检查

| 项 | 要求 | 证据 |
| :--- | :--- | :--- |
| 执行窗口 | 用户确认维护窗口与回滚决策人；旧服务停止写入或使用一致性快照副本 | 变更单/沟通记录（不写入仓库） |
| 源/目标类型 | 明确 `sqlite`/`mysql`/`postgres` 与主机、端口、库名；禁止源与目标指向同一数据库 | 连接参数清单（密码只放环境变量） |
| 目标库 schema | 目标库已执行新版迁移（应用启动 `DB_MIGRATIONS_RUN=true` 或 `pnpm run typeorm -- migration:run -d server/database/data-source.ts`） | 目标迁移完成日志/检查 |
| 磁盘与权限 | 备份路径有足够空间、运行账号对备份目录可写、对源库只读；目标库可写 | `df -h`/权限检查 |
| 版本对齐 | 记录新版本镜像标签/提交、旧版本实例与数据库备份位置 | 发布/变更记录 |
| 安全边界 | 不提交 `.env`、不在命令行参数/日志/报告打印密码或 token；仅在临时 shell 注入环境变量，结束后 `unset` | 终端审计/命令记录 |
| 下载文件 | 旧 `Resource.path` 保留；下载文件本体需单独复制到新环境 `RESOURCE_DOWNLOAD_PATH` 并在验收中核对 | 文件清单/校验 |

## 3. 备份与回滚准备

### 3.1 迁移前备份（必须）

- **SQLite 目标库（推荐使用 CLI backup API，自动生成一致快照）**：
  `pnpm run migrate:legacy -- ... --backup /backup/rss-impact-before-migration.db`（`--backup` **仅支持 SQLite 目标**且与 `--dry-run` 互斥；要求备份路径不等于源/目标；需在写入前生成）。PostgreSQL/MySQL 目标不支持 `--backup`（传入会报错），必须使用下一节外部 dump。
- **SQLite 手工备份（停写后）**：停止应用写入 → 复制主库及 `-wal`/`-shm` 到独立备份目录 → 记录 SHA-256。
- **PostgreSQL**：`pg_dump -Fc -h <host> -p <port> -U <user> -d <database> -f /backup/rss-impact-before-migration.dump`（通过 `pgpass`/受控环境注入密码并在 trace 关闭时使用，证书按 `DB_SSL` 口径；不使用 `--backup` CLI）。
- **MySQL**：`mysqldump --single-transaction --routines --triggers -h <host> -P <port> -u <user> <database> > /backup/rss-impact-before-migration.sql`（密码经受控环境/`--defaults-extra-file` 注入，避免进 shell 历史；不使用 `--backup` CLI）。
- **源库备份**：旧实例数据库应已有独立备份/只读副本；迁移脚本不修改源库，但变更窗口前仍需确认源库可回退。
- **备份验证**：在隔离环境/临时库恢复一次备份，确认可打开、表数量符合预期；记录备份路径、大小、SHA-256（不记录密码）。

### 3.2 回滚步骤

1. 停止新实例/新容器（避免继续写入目标库）。
2. 恢复目标备份：
   - SQLite：用迁移前备份文件覆盖目标库（或恢复数据卷快照），启动前确认文件属主为 `node:node`；残留 `-wal`/`-shm` 按停写状态清理或一并恢复。
   - PostgreSQL：`pg_restore --clean --if-exists -h <host> -p <port> -U <user> -d <database> /backup/rss-impact-before-migration.dump`（或恢复到新库后切换 `DB_NAME`）。
   - MySQL：`mysql -h <host> -P <port> -u <user> <database> < /backup/rss-impact-before-migration.sql`（或恢复到新库后切换 `DB_NAME`）。
3. 旧实例仍在原库保持可用时，切回旧实例/旧代理与 DNS；确认旧库未被迁移脚本写入。
4. 回滚后验证：旧实例可登录、订阅/文章/自定义查询可读、后台任务正常；保留失败报告 JSON 与日志用于复盘。
5. 若仅迁移失败且事务已回滚，确认 `report.errors` 与目标库状态后再决定重试；不得在未确认备份可恢复前重跑正式迁移。

## 4. 演练（仅本地/测试库）

以下演练只使用合成 fixture 与本地临时库，不连接生产、不读取真实数据：

```bash
# 1) 迁移执行器/CLI 回归（SQLite 临时库、dry-run/幂等/备份/管理员密码/脱敏）
pnpm exec vitest run scripts/migrate/runner.test.mjs scripts/migrate/verify-report.test.mjs

# 2) 可选：PostgreSQL/MySQL 容器实测（需要本地 Docker，默认跳过）
MIGRATION_ENGINE_SMOKE=1 pnpm exec vitest run scripts/migrate/engines.integration.test.mjs
```

演练验收：

- SQLite 临时库 dry-run 不改变源/目标哈希；正式迁移可生成备份且幂等重跑跳过已存在行。
- PG/MySQL 容器实测覆盖迁移 up/undo/re-run、SQLite→PG/MySQL、PG↔MySQL 跨引擎与引擎源→SQLite。
- 报告不含密码/哈希/密钥样例；CLI 退出码与报告 `ok` 一致。

## 5. 预演与 dry-run（副本环境）

目标库需先完成新版迁移；在目标副本上执行 `--dry-run` 并落盘报告：

```bash
# SQLite → SQLite（示例路径全部为占位）
pnpm run migrate:legacy -- \
  --source-type sqlite --source <LEGACY_SQLITE_PATH> \
  --target-type sqlite --target <NEW_SQLITE_PATH> \
  --dry-run --report /tmp/migration-dry-run.json

# 校验报告账目（公式：read = inserted + skippedExisting + skippedInvalid）
pnpm run migrate:verify-report -- --report /tmp/migration-dry-run.json --expect dry-run
```

MySQL/PostgreSQL 示例（占位；密码只从环境变量读取，不写命令行、不进 shell 历史；执行前 `set +x` 关闭 shell trace）：

```bash
read -r -s -p "Legacy source password: " LEGACY_SOURCE_PASSWORD; printf '\n'
read -r -s -p "Target password: " LEGACY_TARGET_PASSWORD; printf '\n'
export LEGACY_SOURCE_PASSWORD LEGACY_TARGET_PASSWORD
set +x
pnpm run migrate:legacy -- \
  --source-type postgres --source-host <old-db-host> --source-port 5432 --source-user <readonly-user> --source-database <old-db> \
  --target-type sqlite --target <NEW_SQLITE_PATH> \
  --dry-run --report /tmp/migration-dry-run.json
unset LEGACY_SOURCE_PASSWORD LEGACY_TARGET_PASSWORD
```

（真实执行优先由密钥管理/受控环境注入；不要将真实密码写入命令行、脚本或仓库；`read -r -s` 输入的变量值不会进入 shell 历史。）

dry-run 验收：

- `ok=true`、`errors=[]`；`pnpm run migrate:verify-report --expect dry-run` 退出码 0。
- 各表 `read = inserted + skippedExisting + skippedInvalid`；`warnings.counts` 与 `samples` 中 demo 用户、缺失引用、凭据代理、旧 accessToken、CustomQuery key 重生成等均为可解释项。
- `inserted` 为计划写入数；dry-run 不执行最终唯一约束/长度写入校验，不能替代副本正式演练。
- 人工核对 `skippedInvalid` 与 warning 原因：无未解释丢失；旧 `accessToken` 不在迁移范围需记录数量。

## 6. 正式迁移（副本演练通过并获授权后）

1. 再次确认停写/维护窗口与备份可恢复；如源库有新增写入，重新生成备份并重跑 dry-run。
2. 执行正式迁移（SQLite 目标必须带 `--backup`；管理员密码仅通过环境变量传入并在结束后 `unset`）：

```bash
read -r -s -p "Migration admin password: " MIGRATION_ADMIN_PASSWORD; printf '\n'
export MIGRATION_ADMIN_PASSWORD
set +x
pnpm run migrate:legacy -- \
  --source-type sqlite --source <LEGACY_SQLITE_PATH> \
  --target-type sqlite --target <NEW_SQLITE_PATH> \
  --backup /backup/rss-impact-before-migration.db \
  --admin-email <admin@example.com> \
  --report /tmp/migration-apply.json
unset MIGRATION_ADMIN_PASSWORD

# SQLite 目标：报告 backupCreated 应为 true
pnpm run migrate:verify-report -- --report /tmp/migration-apply.json --expect apply --require-backup
```

PostgreSQL/MySQL 目标正式迁移（占位；不使用 `--backup`，先按 §3.1 使用 `pg_dump`/`mysqldump` 生成外部备份并验证可恢复）：

```bash
read -r -s -p "Legacy source password: " LEGACY_SOURCE_PASSWORD; printf '\n'
read -r -s -p "Target password: " LEGACY_TARGET_PASSWORD; printf '\n'
read -r -s -p "Migration admin password: " MIGRATION_ADMIN_PASSWORD; printf '\n'
export LEGACY_SOURCE_PASSWORD LEGACY_TARGET_PASSWORD MIGRATION_ADMIN_PASSWORD
set +x
pnpm run migrate:legacy -- \
  --source-type postgres --source-host <old-db-host> --source-port 5432 --source-user <readonly-user> --source-database <old-db> \
  --target-type postgres --target-host <new-db-host> --target-port 5432 --target-user <migration-writer> --target-database <new-db> \
  --admin-email <admin@example.com> --report /tmp/migration-apply.json
unset LEGACY_SOURCE_PASSWORD LEGACY_TARGET_PASSWORD MIGRATION_ADMIN_PASSWORD

# PG/MySQL 目标：报告 backupCreated 为 false，不要求 --require-backup；另行校验外部 dump 文件
pnpm run migrate:verify-report -- --report /tmp/migration-apply.json --expect apply
```

3. 幂等性：在副本上重复执行正式迁移（或再次 dry-run/apply）应 `inserted=0`、`skippedExisting` 对应已存在行，不产生重复；生产重复执行需重新评估并获授权。
4. 迁移失败：`report.ok=false` 且事务回滚；按 §3.2 回滚并保留报告，不盲目重跑。

## 7. 迁移后验收清单

- [ ] 报告 `ok=true`、`errors=[]`：SQLite 目标通过 `migrate:verify-report --expect apply --require-backup` 且备份可恢复验证；PostgreSQL/MySQL 目标通过 `migrate:verify-report --expect apply`（报告 `backupCreated=false`），并另行验证外部 `pg_dump`/`mysqldump` 备份存在、SHA-256 与恢复演练。
- [ ] 各表统计与源库对账（user 扣除 demo 跳过、category/feed/article/hook/custom_query/resource/daily_count/hook_log 及连接表）；`skippedInvalid` 与 warnings 全部可解释。
- [ ] 旧 `CustomQuery.id/key` 保留；抽查旧 `/api/custom-query/rss/:id?key=` 路径可访问（不打印 key 到日志/工单）。
- [ ] 旧 UI 路由 301 重定向（`/feed`、`/category`、`/article`、`/hook` 等）与语言前缀保留。
- [ ] 管理员使用新密码可登录；普通旧用户不能使用旧 bcrypt 密码，需管理端重置；OIDC 迁移账号 `providerId` 与 `OIDC_PROVIDER_ID` 一致。
- [ ] 旧环境变量映射（`DATABASE_*`→`DB_*`、`SESSION_SECRET`→`BETTER_AUTH_SECRET`、`BASE_URL`→`BETTER_AUTH_URL`、`ENABLE_REGISTER`→`DISABLE_REGISTRATION`、`AUTH0_*`→`OIDC_*`）核对；新变量优先。
- [ ] 下载文件/资源路径核对；HookLog 脱敏与截断符合预期。
- [ ] 回滚演练：在副本或预演环境验证备份恢复后旧实例/旧数据可读；记录 RTO/RPO。

## 8. 证据留存

- 保留：dry-run/apply 报告 JSON、校验器输出、备份路径与 SHA-256、操作时间与执行人（脱敏）、源/目标迁移前后计数、回滚验证记录、异常与处理。
- 不保留/不打印：数据库密码、OIDC client secret、`MIGRATION_ADMIN_PASSWORD`、真实 `CustomQuery.key`、旧 accessToken、完整 `.env`。
- 真实生产迁移仍待用户授权与维护窗口；本 runbook 的本地演练不构成生产迁移授权。
