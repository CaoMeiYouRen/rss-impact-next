# RSS Impact Next 使用与配置

## 1. 当前说明

`rss-impact-next` 目前处于重构早期阶段，本文档用于统一开发环境、运行方式与配置约定。

## 2. 本地开发

### 2.1 依赖要求

- Node.js `^22.23.4 || ^24.22.1 || >=26.12.1`（与 `package.json` 的 `engines.node` 一致，对齐 `push-all-in-one@4.8.0` 的 engines 要求；当前 CI 使用 Node 24，Docker 基座使用 Node 24.22.2，本地验证使用 Node 24.22.1；锁定的 `better-sqlite3@12.11.1` 已声明支持 Node 26）
- 包管理器：`pnpm@11.28.5`（`packageManager` 固定，CI 与 Docker 使用同一版本）

### 2.2 安装与启动

```bash
# 安装依赖
npm install

# 启动开发服务
npm run dev
```

### 2.3 常用命令

```bash
# Lint
npm run lint

# 类型检查
npm run typecheck

# 测试
npm run test

# 覆盖率
npm run test:coverage

# 构建
npm run build
```

## 3. Docker 运行

项目包含 `Dockerfile`（Node `24.22.2-alpine3.23`、显式白名单 COPY、非 root `node` 用户、`HEALTHCHECK`）与 `docker-compose.yml`（仅绑定 `127.0.0.1:3000`、数据/下载持久化卷、必需密钥通过环境变量注入）。`.dockerignore` 排除 `.env`、`.env.*`、`.data`、`.session`、`artifacts`、测试与构建产物，禁止将本地秘密与数据库带入镜像。

基础步骤：

1. 准备必需环境变量（可写入仓库外 `.env` 或部署平台 secret）：`BETTER_AUTH_SECRET`、`BETTER_AUTH_URL`、`HEALTH_CHECK_SECRET`。
2. 按需追加安全相关配置：`TRUSTED_PROXIES`（仅当直连来源属于可信代理时才解析 `X-Forwarded-For`）、`DISABLE_REGISTRATION=true`（关闭公开注册）、`MAX_FEEDS_PER_USER`（每用户订阅上限，默认 500，`0` 不限制）、`ALLOW_PRIVATE_FEED_URLS`/`ALLOW_PRIVATE_FEED_URLS_ALLOW_PRODUCTION`（默认关闭私网 RSS 源，云元数据地址始终拒绝）、`SSRF_GUARD_ENABLED`/`SSRF_ALLOW_PRIVATE_NETWORK`/`SSRF_ALLOWED_CIDRS`/`SSRF_BLOCKED_CIDRS`（Hook 出站 SSRF 策略，与 RSS 源策略独立）。
   - 单实例限流与可信代理部署注意：限流为单实例内存实现，多实例/水平扩展需在网关或共享存储层限流（当前不引入 Redis）；反向代理或 Docker/Compose 部署时必须把实际直连地址（例如 Docker bridge 网关 `172.18.0.1` 或代理容器 IP）配置到 `TRUSTED_PROXIES`，否则代理后所有用户会共享同一 IP 桶并可能触发认证限流误伤；反向代理还应设置 `client_max_body_size`（至少覆盖 `/api/feeds/import` 的 16 MiB 上限）。未知 `/api/auth/*` 路径已归一为同一限流桶。
3. 执行 `docker compose up -d`（Compose 已设置 `DB_MIGRATIONS_RUN=true`，首次启动自动在 `rss-impact-data` 卷内执行迁移），通过 `docker compose ps`/健康检查确认 `/api/health` 正常。
4. 使用 `docker compose down` 停止服务（数据保留在 `rss-impact-data` 卷）。

### 3.1 镜像发布（GitHub Actions）

`.github/workflows/docker.yml` 负责测试、原生多架构构建与镜像发布：

- 触发方式：`push` 到 `master`（仅当镜像构建输入或内置 `test` 作业的 Vitest 输入变化，如 `Dockerfile`、依赖/源码、`tests/unit/**`、`vitest.config.ts` 与工作流文件变化；文档等无关改动不触发），或通过 Actions 页面 / `gh workflow run docker.yml --ref master` 手动触发（`workflow_dispatch`；构建与发布仅针对 `master` 分支，其他分支手动触发仅执行 `test`）。
- 构建阶段：先运行 `test`（`pnpm install --frozen-lockfile`、`check`、`lint`、`typecheck`、`build`、`test`）；测试通过后按矩阵在原生 runner 分别构建 `linux/amd64`（`ubuntu-latest`）与 `linux/arm64`（`ubuntu-24.04-arm`），通过 `push-by-digest=true` 推送单平台镜像并上传 digest artifact，再由独立 `publish` job 合并 manifest list 并打标签。
- 兼容性：构建步骤显式关闭 `provenance` 与 `sbom`（`provenance: false`、`sbom: false`），避免 ACR 不识别 OCI attestation manifest。
- 标签策略：`latest`、`YYYY-MM-DD`（`Asia/Shanghai`）、`sha-<短提交 SHA>`；`docker/metadata-action` 使用 `flavor: latest=false` 避免自动生成额外 latest 标签。
- ARM runner 回退：仓库为公开仓库，使用 GitHub 托管 `ubuntu-24.04-arm`；如后续不可用，应将矩阵中的 `runner` 切换为可用的自托管 `arm64` runner 标签，或暂时移除 arm64 矩阵项，不要通过 QEMU 模拟绕过。

目标镜像仓库（`<owner>` 为 GitHub 仓库所有者小写形式，工作流会自动对 `github.repository` 转小写）：

| Registry | 镜像地址 | 登录凭据 |
| :--- | :--- | :--- |
| Docker Hub | `docker.io/<owner>/rss-impact-next` | Repository secrets：`DOCKER_USERNAME`、`DOCKER_PASSWORD`（建议 Docker Hub Access Token） |
| GitHub Container Registry | `ghcr.io/<owner>/rss-impact-next` | 自动 `secrets.GITHUB_TOKEN`（工作流授予 `packages: write`） |
| 阿里云容器镜像服务（ACR） | `registry.cn-hangzhou.aliyuncs.com/<owner>/rss-impact-next` | Repository secrets：`ALIYUN_USERNAME`、`ALIYUN_PASSWORD` |

> 所需 Repository secrets 已配置为：`DOCKER_USERNAME`、`DOCKER_PASSWORD`、`ALIYUN_USERNAME`、`ALIYUN_PASSWORD`；`GITHUB_TOKEN` 由 Actions 自动注入，无需手动配置。工作流不打印、不硬编码任何凭据，最小权限为 `contents: read` 与必要的 `packages: write`。

### 3.2 Hook 出站安全、队列与日志保留

Hook 出站（Webhook / 通知推送 / 远程推送等）使用独立于 `ALLOW_PRIVATE_FEED_URLS` 的 SSRF 策略：

- `SSRF_GUARD_ENABLED`：默认 `true`，仅显式 `false` 关闭校验。
- `SSRF_ALLOW_PRIVATE_NETWORK`：默认 `false`，控制私网/回环/CGNAT/ULA 是否放行；链路本地、云元数据、保留/组播与 IPv4-mapped/translated IPv6 默认拒绝（全部 IPv4-mapped IPv6 默认拒绝，需显式 IPv4 CIDR allowlist 才放行）。
- `SSRF_ALLOWED_CIDRS` / `SSRF_BLOCKED_CIDRS`：逗号分隔的额外放行/封禁 CIDR，allowlist 优先级最高（可覆盖默认拒绝规则，包括云元数据；不建议放行云元数据）。
- 订阅配额：`MAX_FEEDS_PER_USER`（默认 500，`0` 不限制）同时约束 OPML 导入与直接创建订阅；同进程内按用户串行计数并配合导入事务回滚，多实例极端并发下的跨实例配额一致性由共享锁/网关负责（当前单实例边界）。
- 自托管的本地 qBittorrent、本地 OpenAI 兼容端点或本地 Webhook 需显式设置 `SSRF_ALLOW_PRIVATE_NETWORK=true` 或将目标加入 `SSRF_ALLOWED_CIDRS`；云元数据地址（如 `169.254.169.254`）默认始终拒绝，除非部署者明确将其加入 allowlist。
- 请求会在每一跳重定向和连接前解析并固定 IP；Hook 关联代理与通知 `config`/`option` 中的代理字段均需通过同一代理策略校验（禁止内嵌凭据，重定向仅同源保留 Authorization/Cookie 等敏感头）。
- Hook 队列并发：`HOOK_LIMIT_MAX`（10）、`NOTIFICATION_LIMIT_MAX`（5）、`DOWNLOAD_LIMIT_MAX`（5）、`AI_LIMIT_MAX`（3）、`BIT_TORRENT_LIMIT_MAX`（5）；单任务默认超时 10 分钟，进程内队列（重启丢失未完成任务，多实例重复执行见阶段 2 已知限制）。
- Hook 日志仅记录 `notification` / `webhook` 两类，写入前递归脱敏并截断 8KB；执行前先落 `unknown`，结束后更新 `success`/`fail`。过期日志与资源由 Nitro 定时任务 `hook-retention` 每日 04:00 清理（日志 `LOG_SAVE_DAYS` 默认 30 天；资源 `RESOURCE_SAVE_DAYS` 默认 30 天，并清理 `RESOURCE_DOWNLOAD_PATH` 内无引用孤儿文件，排除 `.db/.sqlite` 与路径越界），清理操作幂等；`REVERSE_TRIGGER_LIMIT`（默认 10）限制反转触发最近 1 小时同一订阅源的日志数。
- 资源下载：`RESOURCE_DOWNLOAD_PATH`（默认 `./data/download`）、`RESOURCE_SAVE_DAYS`（默认 30）、`RESOURCE_MAX_FILE_SIZE`（默认 500 MiB，支持 `500 MiB` 等体积格式，`0` 禁用）；BitTorrent/下载 Hook 受同一 Hook SSRF 策略约束，本地 qBittorrent 或本地下载源需显式放行。
- 自定义查询：`CACHE_EXPIRE`（默认 300 秒，内存有界 TTL 缓存，更新/删除立即失效）；`PUBLIC_BASE_URL`（优先）或 `BETTER_AUTH_URL`/`BASE_URL` 用于派生公开访问 URL；公开路由 `/api/custom-query/rss/:id?key=...` 无登录 envelope，key 恒定时间比较且不写日志。

## 4. 数据库配置

> 本节为重构期配置约定，最终以实际实现和发布说明为准。

### 4.1 支持目标

- 开发环境：优先 SQLite
- 生产环境：MySQL / PostgreSQL

### 4.2 迁移原则

1. 首先保证 SQLite 路径可用。
2. 在 MySQL/PostgreSQL 上补齐兼容验证。
3. 统一通过配置层读取数据库连接参数。

### 4.3 建议配置项

- `DATABASE_TYPE`：数据库类型
- `DATABASE_HOST`：数据库地址
- `DATABASE_PORT`：数据库端口
- `DATABASE_USERNAME`：数据库账号
- `DATABASE_PASSWORD`：数据库密码
- `DATABASE_DATABASE`：数据库名

## 5. 功能状态说明

- 已可用：Nuxt 应用、统一 API 响应与校验、TypeORM 数据库连接、Better-Auth 认证（注册/登录/会话）、caomei-ui 应用壳/认证布局、Nitro Tasks 后台任务骨架。
- UI 基座（S1.0，2026-12-21）：已接入 `caomei-ui@1.9.0` + `@lucide/vue`（Nuxt 模块、主题 token 桥接与暗色品牌 token）；全部页面已迁移至 caomei-ui，PrimeVue 已移除。
- UI 基线与认证（S1.1，2026-12-21）：根 Provider（Toast/Confirm/Tooltip/Config）、响应式应用壳（桌面侧边栏 + 移动抽屉）、登录/注册页、三态主题（light/dark/system，SSR 首帧内联脚本防闪烁）、`zh-CN`/`en-US` i18n（`prefix_except_default`）、全局鉴权路由守卫与 `isAdmin` 派生；Playwright + axe E2E/a11y 基线（`pnpm run test:e2e` / `pnpm run test:a11y`）。全部页面已迁移至 caomei-ui 并接入 i18n。
- 阶段 1 收口（S1.2–S1.4，2026-12-21）：/feeds、/categories、/articles、/ 工作台、/proxy-configs、/personal 已完成 caomei-ui 重做（含快速添加预览、OPML 导入导出、文章筛选/批量已读/详情最大化、代理 CRUD、密码修改）；PrimeVue 依赖/插件/图标/旧主题变量已全部移除，`pnpm run check` 校验残留与 i18n 词条一致性。
- 阶段 2B（2026-12-22）：Hook 共享出站 HTTP/SSRF 守卫、通知推送包装、密钥掩码与日志脱敏/截断、进程内 Hook 队列与优先级、HookLog 生命周期与 `hook-retention` 清理任务、`FeedFetchService` 正常/反转 Hook 派发挂点已接入。
- 阶段 2C（2026-12-22）：notification / webhook / regular / aiSummary 执行器、AI OpenAI 兼容客户端与 token 近似切分、Hook CRUD/options 与 HookLog 只读 API、配置掩码保留与反转触发限流。
- 阶段 2D（2026-12-22）：download / bitTorrent Hook 执行器、qBittorrent 最小 WebAPI 客户端、流式下载与 MD5/MIME、ResourceService、`/api/resources` 只读/删除 API、受管 `autoRemove` 与资源/孤儿文件清理。
- 阶段 2E（2026-12-22）：CustomQuery CRUD、有界候选集查询、RSS 2.0 / Atom / JSON Feed 序列化、公开 `key` 授权路由、内存有界 TTL 缓存与更新/删除失效。
- 阶段 2F（2026-12-22）：`/hooks`、`/custom-queries`、`/resources`、`/hook-logs` 页面与移动端卡片、共享过滤条件编辑、侧栏入口与双语词条、E2E/axe 验证。
- 进行中（2026-12-24 已立项，方案 B）：阶段 3 已登记，3S-A（安全/一致性残余加固）、3S-B（API 错误本地化、2F UI/E2E 残余收敛）、3A（admin-only 管理端与日统计）与 3B（可选 OIDC/Auth0 登录与个人资料编辑）与 3C（旧库迁移 CLI、路由/环境变量兼容、PG/MySQL 实测）已完成并通过独立 Review Gate；后续 3D 交付按序推进（旧库 ID 按 §7 推荐默认 A 实现；真实生产旧库迁移、真实 OIDC 凭据与正式发布授权仍待人工确认），详见 [阶段 3 实施规划（2026-12-24）](./plan/drafts/2026-12-24-phase3-admin-migration-delivery-implementation-plan.md) 与 [当前待办](./plan/todo.md)。
- 管理端（3A，2026-12-24）：`/admin/users`（用户列表/搜索/角色过滤、创建/编辑/重置密码/删除，响应脱敏，禁止自删与删除/降级最后一个管理员）、`/admin/system`（运行时与数据库信息脱敏、SQLite VACUUM 仅 SQLite、空订阅清理仅禁用不删除）、`/admin/daily-count`（日统计查询与最近 N 天含今天幂等重算）；`/api/admin/*` 全部 `requireAdmin`，普通用户路由跳转首页、API 返回 403；每日 01:00 `daily-count` 任务统计前一天计数。删除用户仅清理认证数据（Session/Account），业务数据保留；管理端敏感操作写入 `[admin-audit]` 结构化日志（操作人/目标/动作/脱敏摘要，不记录密码与邮箱原文）；空订阅清理仅禁用未关联本用户 Hook/自定义查询的启用订阅（不删除数据，可在订阅页重新启用）。
- 第三方登录（3B，2026-12-24，可选）：配置 `OIDC_ISSUER`（如 Auth0 `https://<tenant>.auth0.com`，自动派生 discovery）或 `OIDC_DISCOVERY_URL`、`OIDC_CLIENT_ID`、`OIDC_CLIENT_SECRET` 后，登录/注册页显示第三方入口（可选 `OIDC_PROVIDER_ID`/`OIDC_DISPLAY_NAME`/`OIDC_SCOPES`）；回调地址 `{BETTER_AUTH_URL}/api/auth/callback/{OIDC_PROVIDER_ID}` 需在 IdP 注册（`OIDC_PROVIDER_ID` 仅字母/数字/-/_、≤64 字符，不可为保留值 `credential`）；OAuth 回调错误统一重定向到默认语言 `/login?error=...`。未配置或不完整时保持仅邮箱密码登录；生产环境非本机地址要求 HTTPS。`DISABLE_REGISTRATION=true` 同时禁止 OIDC 新用户注册。不按邮箱自动合并已有账号：同邮箱未绑定第三方登录时提示使用原方式登录；不记录/回显第三方 token。个人中心支持修改显示名称。邮箱验证/密码重置/演示模式与旧 accessToken 未纳入（待 SMTP 通道与单独裁定）。
- 旧版数据迁移（3C，2026-12-24）：提供离线只读迁移 CLI `pnpm run migrate:legacy -- ...`（旧版 SQLite/MySQL/PostgreSQL → 已执行新版迁移的 SQLite/MySQL/PostgreSQL 目标；连接参数：`--source-type/--target-type`、SQLite 用 `--source/--target`，MySQL/PG 用 `--source-host/--source-port/--source-user/--source-database` 与 `--target-*`，密码仅从环境变量读取（默认 `LEGACY_SOURCE_PASSWORD`/`LEGACY_TARGET_PASSWORD`，可用 `--source-password-env/--target-password-env` 改名）；`--dry-run` 只读计算并输出报告（报告 `inserted` 为计划写入数，不执行最终唯一约束/长度等写入校验），`--report <file>` 写 JSON 报告，`--backup <file>` 在写入前通过 SQLite backup API 生成一致快照（要求备份路径不等于源/目标；建议先停写；MySQL/PostgreSQL 请分别用 `mysqldump`/`pg_dump` 备份与回滚）；MySQL/PG 连接可用 `--source-ssl`/`--target-ssl`（默认校验证书），本地自签/容器环境用 `--source-ssl-insecure`/`--target-ssl-insecure`（关闭证书校验，存在 MITM 风险）；源库只读打开/只读会话，不修改源库，不读取或输出真实生产库；禁止源/目标指向同一数据库）。旧主键以字符串保留、旧 `CustomQuery` 的 `id`/`key` 原样保留，旧 `/api/custom-query/rss/:id?key=` 链接继续可用；旧 UI 路由（`/feed`、`/category`、`/article`、`/hook`、`/webhook-log`、`/custom-query`、`/proxy-config`、`/resource`、`/admin/user`）301 重定向到新路由并保留 locale 前缀与查询串；旧环境变量在未设置新变量时自动映射（`DATABASE_HOST/PORT/USERNAME/PASSWORD/DATABASE`→`DB_*`、`DATABASE_SSL`→`DB_SSL`、`SESSION_SECRET`→`BETTER_AUTH_SECRET`、`BASE_URL`→`BETTER_AUTH_URL`、`ENABLE_REGISTER`→`DISABLE_REGISTRATION`（语义反转）、`AUTH0_ISSUER_BASE_URL/AUTH0_CLIENT_ID/AUTH0_SECRET`→`OIDC_*`；旧 `AUTH0_BASE_URL` 是应用地址不映射为 issuer；仅未显式配置新 OIDC issuer 时 providerId 默认 `auth0` 以匹配迁移账号）。`DB_SSL=true` 默认校验证书，自签证书可设 `DB_SSL_REJECT_UNAUTHORIZED=false`。旧 bcrypt 密码哈希与新 Better-Auth scrypt 不兼容，不迁移；迁移时通常必须用 `--admin-email <email>` + 环境变量 `MIGRATION_ADMIN_PASSWORD` 为管理员设置新密码（≥8 字符），否则旧用户均无可用密码；其余用户迁移后由管理端重置密码；旧 `auth0Id` 迁移为 Account（providerId 默认 `auth0`，可用 `--auth0-provider-id` 指定；若新环境配置新的 OIDC/Auth0，需将 `OIDC_PROVIDER_ID` 设为 `auth0` 以匹配迁移账号）；旧 `accessToken`、demo 用户、含内嵌凭据的代理 URL 不迁移（报告计数与样例）；旧 `HookLog` 的 data/headers 递归脱敏并截断后迁移；旧会话与下载文件本体不迁移（`Resource.path` 保留，文件需手动复制到 `RESOURCE_DOWNLOAD_PATH`）。迁移前先在目标库执行新版迁移（启动应用并设置 `DB_MIGRATIONS_RUN=true` 或 `pnpm run typeorm -- migration:run -d server/database/data-source.ts`）；报告不含密码/密钥/配置原文。PG/MySQL 已在真实容器（postgres:16-alpine / mysql:8.4）通过已提交可选集成测试 `scripts/migrate/engines.integration.test.mjs`（`MIGRATION_ENGINE_SMOKE=1 pnpm exec vitest run scripts/migrate/engines.integration.test.mjs`，默认跳过）验证新版迁移 up + undo（含 MySQL 回滚分支）+ re-run、SQLite→引擎目标迁移与幂等重跑、PG→MySQL/MySQL→PG 跨引擎目标迁移、引擎源库→SQLite 迁移；真实生产旧库迁移与旧 REST API 全量兼容不在自动范围（旧 API 兼容为非目标，真实迁移需人工在备份副本上执行）。迁移失败或需回滚时：SQLite 用 `--backup` 文件或文件副本覆盖恢复，PostgreSQL/MySQL 用对应 dump 恢复到新库后重新执行迁移。完整字段/命令说明见本节与 `scripts/migrate-legacy.mjs --help`。
- API 错误响应：`/api/*` 统一 envelope，支持 `Accept-Language` 本地化（默认 `zh-CN` 兼容，可选 `en-US`），覆盖 400/401/403/404/409/413/429/500 与校验错误；不返回堆栈、密钥或内部实现细节。

详情请参考：

- [迁移方案](./plan/migration.md)
- [路线图](./plan/roadmap.md)
- [当前待办](./plan/todo.md)

## 6. Claude Agent Teams（实验性）

本项目支持使用 Agent Teams 进行并行协作。推荐结构：

- Lead：`@full-stack-master`
- Developer：`@developer`
- Test：`@test-engineer`
- Code Auditor：`@code-auditor`（必选，除仅文档改动外）

测试策略约定：

1. 默认仅运行与改动相关的定向测试。
2. 仅在“核心高影响改动”或“合并到 `master` 前”执行全量测试。
3. UI 验证由测试侧端到端流程承担（真实浏览器）。

审查策略约定：

1. 业务功能代码改动：必须审查。
2. 新增或修改测试用例：必须审查。
3. 仅文档改动：可跳过审查。

详细模板与会话示例见：

- [Agent Teams 指南](./agent-teams.md)
