# RSS Impact Next 阶段 3 实施规划：残余收敛、管理端、账号补齐与旧库迁移交付（草案，2026-12-24）

> **状态（2026-12-24 更新）：用户已授权阶段 3 推进，本规划按推荐方案 B 正式立项（`docs/plan/todo.md` 阶段 3），3S-A、3S-B、3A、3B、3C 与 3D 全部已完成（Review Gate 复审收口见 `artifacts/review-gate/`），阶段 3 收口（不自动发布）。** 本轮仅采用不改变安全/权限/外部承诺的推荐默认（每用户订阅上限默认 500 可配置、限流保持单实例仅文档化不引 Redis、残余收敛前置、不授权自动发布）；§7 中旧库 ID 策略按推荐默认 A（保留旧数值 ID 作为字符串主键）实施，真实生产旧库迁移与 MySQL/PG 生产实例操作仍需人工确认；admin 与 OIDC 按 §7 推荐默认 A 实施（非新增裁定）；不改 `AGENTS.md`。历史说明：本文件最初为只读调研 + 规划草案，不含实现代码。
>
> **关联文档**：[四阶段实施方案](./2026-12-20-caomei-ui-1.9.0-four-stage-implementation-plan.md)、[决策细化与 S1.0/S1.1 实施就绪计划](./2026-12-21-decision-options-and-s1-implementation-ready-plan.md)、[阶段 2 实施规划](./2026-12-21-phase2-hook-custom-query-implementation-plan.md)、[新定位规划候选](./2026-12-20-repositioning-next-phase-candidates.md)、[数据库设计](../../design/database.md)、[认证设计](../../design/authentication.md)、[迁移方案](../migration.md)、[路线图](../roadmap.md)、[当前待办](../todo.md)、[积压待办](../backlog.md)。
>
> **基线（只读核对，2026-12-24）**：`master` @ `dbe8c76`（2026-12-23，工作区干净，`HEAD` 与 `origin/master` 同步）；阶段 1（S1.0–S1.4）与阶段 2（2A–2F）均已完成并独立 Review Gate Pass；最近一次 CI（2026-12-23 `dbe8c76` push）四个工作流全部 success。

## 0. 结论摘要

- **推荐主线：先做阶段 2 残余加固，再按原阶段 3 规划推进交付**。建议顺序为 `3S-A → 3S-B → 3A → 3B → 3C → 3D`：
  1. **3S-A 阶段 2 后端残余与安全加固**（估算 1.5–2.5 人日）：import 认证前缓冲、限流残余、导入事务与配额、AI/regular/HookLog 一致性、下载/BitTorrent 竞态与状态同步、CustomQuery 公开路由与 XML 清洗。
  2. **3S-B 错误码本地化、前端/E2E 与文档收敛**（估算 1.5–2.5 人日）：APP 错误码与 `Accept-Language` 本地化基线、2F 页面残余修复、补 E2E 覆盖、迁移矩阵/文档状态同步。
  3. **3A admin-only 管理端**（估算 3–4 人日）：用户管理、系统信息/维护、日统计（`DailyCount` 统计任务/重算/页面）；普通用户严格拒绝，admin 不默认跨用户读写业务数据。
  4. **3B 认证/账号补齐**（估算 2–3.5 人日）：可选 OIDC/Auth0 登录（可配置开关）、个人资料补齐；邮箱验证/密码重置/演示模式按 §7 裁定决定是否纳入。
  5. **3C 旧库迁移与兼容**（估算 5–8 人日）：离线迁移 CLI（只读旧库 + `--dry-run`/报告/备份指引）、fixture 与迁移测试、旧 UI 路由重定向、环境变量兼容映射、真实 PostgreSQL/MySQL 容器实测、旧 `CustomQuery` URL 保持兼容。
  6. **3D 交付与发布准备**（估算 2–3 人日）：Docker/Compose 加固与容器冒烟、备份恢复演练、部署/升级/回退文档、发布 checklist；**不自动发布**。
- **总估算**：约 **15–23.5 人日**（3S 残余 3–5 人日 + 3A–3D 细化分片 12–18.5 人日；原四阶段方案粗粒度口径为 12–20 人日）。建议拆为 2 个迭代执行：迭代 1 = 3S-A、3S-B、3A；迭代 2 = 3B、3C、3D（每迭代 3 个切片）。
- **待用户确认项见 §7**（推荐默认已标注）：旧库 ID 策略、迁移源库范围、admin 权限边界、OIDC/账号范围、演示模式、残余收敛纳入、注册默认与订阅上限、限流单实例/Redis、PG/MySQL 实测与错误本地化时序、仅 Chromium 策略、发布授权、`AGENTS.md` 当前阶段同步授权、旧 `accessToken`/API Token 取舍。注（2026-12-24）：3S/3A/3B/3C 已按推荐默认实施（含 3C 保留旧 ID 字符串、跨引擎迁移本地容器实测、旧 accessToken 默认不迁移）；真实生产旧库迁移、真实 OIDC 凭据、正式发布授权等仍待人工确认。
- **明确非目标**：阶段 4 的阅读页 AI 摘要/翻译入口与自然语言规则草稿（待阶段 3 收口后单独确认）；旧 REST API 全量兼容层；独立 AI 对话/工作流/Agent/MCP 平台；多实例共享队列/Redis（默认仅文档化，若需多实例部署另立切片）；TS7 升级；跨仓库改动；自动发版/自动合并 PR。

## 1. 基线核对（只读，2026-12-24）

### 1.1 工程与交付基线

| 项 | 事实 | 证据 |
| :--- | :--- | :--- |
| 分支 / HEAD | `master` @ `dbe8c76`（`test: 新增 Node 版本与 CI/Docker 固定版本一致性回归检查`）；工作区干净，`origin/master` 同步 | `git status --short`、`git rev-parse --short HEAD origin/master` |
| 运行时 / 包管理 | Node `^22.23.4 \|\| ^24.22.1 \|\| >=26.12.1`（CI 固定 Node 24，Docker `node:24.22.2-alpine3.23`）；`pnpm@11.28.5` | `package.json`、`.github/workflows/{test,release,docker}.yml`、`Dockerfile` |
| 工具链 | TypeScript 6.0.3、ESLint 10.17.0、eslint-config-cmyr 3.0.0、Vitest 5.1.2、Nuxt 4.7.1、Vite 8.4.5、Playwright 1.66.1（Chromium） | `package.json`、`pnpm-lock.yaml` |
| 质量门 | `pnpm run check`（UI 残留 + i18n parity）、`lint`（0 error / 9 既有 warning）、`typecheck`、`build`、`test`（57 文件 / 427 用例）、`test:e2e`（72 passed，2026-12-22 基线）、`lint:md`、`docs:build` | `package.json`、近期验证记录 |
| CI 工作流 | `Test`、`Publish Docker Image`、`Release`（semantic-release 命令保持注释，不自动发布）、`Run TODO to Issue`；2026-12-23 `dbe8c76` push 四个工作流均 success | `.github/workflows/`、GitHub Actions 记录 |
| 数据库 | TypeORM 1.1.4；SQLite 已实测（全量迁移/幂等/回滚）；PostgreSQL/MySQL 已有配置与迁移分支，但**未连接真实实例验证** | `server/database/`、`todo.md` 2A 验证边界 |
| 测试与证据 | 单测/集成 57 文件、E2E 7 个 spec（3 视口，Chromium）；Review Gate 记录在 `artifacts/review-gate/`；UI 验证记录在 `artifacts/ui-validation/` | `tests/`、`artifacts/` |

### 1.2 已交付能力（阶段 1 / 阶段 2）

- **新定位阶段 1（S1.0–S1.4，2026-12-21）**：接入 `caomei-ui@1.9.0` + `@lucide/vue`、i18n（`zh-CN` 默认 + `en-US`，`prefix_except_default`）、三态主题（SSR 防 FOUC）、应用壳/登录/注册、`/feeds`、`/categories`、`/articles`、`/` 工作台、`/proxy-configs`、`/personal`、`/about`；PrimeVue 依赖/插件/图标/旧主题已移除；Playwright + axe 基线与 `check` 门禁已接入。
- **新定位阶段 2（2A–2F，2026-12-22，独立 Review Gate Pass）**：
  - 2A：`Hook`/`HookLog`/`CustomQuery`/`Resource`/`DailyCount` 实体、显式连接表、双分支迁移与回滚、`lib/hooks/filter` 语义、Zod 校验、旧 fixture 兼容测试。
  - 2B：共享出站 HTTP/SSRF 守卫、通知包装、Hook 队列/优先级/超时、HookLog 脱敏/截断、`hook-retention` 清理、`FeedFetchService` 正常/反转派发挂点。
  - 2C：`notification`/`webhook`/`regular`/`aiSummary` 执行器、反转触发、Hook CRUD/options 与 HookLog 只读 API、密钥掩码保留、`htmlToMarkdown` 基于 jsdom DOM 解析。
  - 2D：`download`/`bitTorrent` 执行器、qBittorrent 最小客户端、资源服务与只读/删除 API、`RESOURCE_MAX_FILE_SIZE`、受管 `autoRemove` 与资源/孤儿清理。
  - 2E：CustomQuery CRUD、有界候选集查询、RSS 2.0 / Atom / JSON Feed 输出、公开 `/api/custom-query/rss/:id?key=`、内存有界 TTL 缓存。
  - 2F：`/hooks`、`/custom-queries`、`/resources`、`/hook-logs` 页面与组件、侧栏入口、双语词条、E2E/a11y/视觉证据。
- **阶段 2 完成后现状**：页面含 feeds/categories/articles/hooks/custom-queries/proxy-configs/resources/hook-logs/personal/login/register/about/index；API 含 feeds/categories/articles/proxy-configs/hooks/hook-logs/custom-queries/custom-query/resources/health/auth；侧栏管理分组仅有占位项（`nav.adminTitle`/`nav.adminUsers` 禁用且标“即将上线”）。

### 1.3 差距事实（支撑阶段 3 规划）

- **管理端**：`requireAdmin` 已存在于 `server/utils/session.ts`，但无 `/admin/*` 页面、无 `server/api/admin/*` 或管理中间件；`DailyCount` 实体/迁移已建但**无统计写入/重算任务/管理 API**；无系统信息、SQLite vacuum、空订阅清理、用户管理 API/页面。
- **认证/账号**：已有 Better-Auth Email/Password、Session、Account（预留 OIDC）、`DISABLE_REGISTRATION` 开关、`personal` 改密（`revokeOtherSessions`）；无 `socialProviders`/OIDC/Auth0 配置、无 OAuth 回调与绑定规则、无 `demo` 账号策略、无邮箱验证/密码重置、无资料编辑（只读展示）。
- **旧库迁移**：阶段 2A 实体/连接表/迁移已就绪，`BaseEntity` 主键为字符串且仅在缺省时生成雪花 ID（可保留旧数值 ID）；`CustomQuery.key` 与公开 `/api/custom-query/rss/:id?key=` 已兼容；但无 `scripts/migrate-legacy*`/`scripts/migrate/`、无旧库 fixture/报告/备份/回滚脚本、无旧 UI 路由重定向、无旧环境变量映射读取；PostgreSQL/MySQL 未连接真实实例（MySQL 双引号标识符/`key` 保留字/表达式默认值风险未实证）。
- **交付**：Dockerfile 已改写为 Nuxt `.output` + 非 root + HEALTHCHECK + 显式白名单 COPY；`docker-compose.yml` 有必需密钥/卷/健康检查/`DB_MIGRATIONS_RUN=true`，但无 `read_only`/资源限制；Docker 工作流已支持原生多架构 push-by-digest 与多仓库；Release 工作流 release 命令保持注释；无备份恢复演练与正式发布 checklist。
- **既有遗留**：Playwright 仅 Chromium；个人中心改密成功路径 E2E 缺失；API 错误消息为中文硬编码（`server/utils/errors.ts`/`error-handler.ts`），无稳定错误码/Accept-Language 本地化；`AGENTS.md` 当前阶段仍写“阶段 2 待启动”（修改需用户授权，见 §7）。注：调研基线时 `docs/plan/migration.md` 功能迁移矩阵仍将阶段 2 已交付能力标为“规划中”，本轮规划文档同步已修正 §4/§5/§6/§7 为现状/规划中口径（阶段 3 未立项）。

## 2. 现状与差距、阶段 2 残余清单

### 2.1 对照原阶段 3 规划的差距

| 原规划切片 | 当前已具备 | 缺口（阶段 3 目标） |
| :--- | :--- | :--- |
| 3A admin-only 管理端 | `requireAdmin`、`User.role`、`isAdmin` 派生、管理分组占位、`DailyCount` 实体/迁移 | 管理路由守卫/页面（用户/系统/日统计）、`/api/admin/*`、用户 CRUD 与自删/最后管理员保护、系统信息（脱敏）、SQLite vacuum（仅 SQLite）、空订阅清理、`DailyCount` 统计任务/重算/查询、管理端 E2E/a11y/i18n |
| 3B 认证/账号补齐 | Email/Password、Session/Account、改密吊销其他会话、`DISABLE_REGISTRATION`、Account 预留 OIDC | 可选 OIDC/Auth0（Better-Auth social provider 或 OIDC 插件，需先核实 1.7.31 API）、绑定/邮箱冲突规则、登录/注册 OAuth 入口、个人资料编辑；邮箱验证/密码重置/演示模式按裁定 |
| 3C 旧库迁移与兼容 | 阶段 2A 实体/连接表/迁移、字符串主键、`CustomQuery.key` 与公开路由兼容 | 只读旧库迁移 CLI（SQLite/MySQL/PG）、`--dry-run`/对账报告/备份回滚、旧 fixture 与样本演练、密码哈希兼容评估与重置流程、旧 UI 路由重定向、旧 env 映射文档/兼容、真实 PostgreSQL/MySQL 实测 |
| 3D 交付 | Dockerfile/compose 基础、CI 4 工作流、多架构镜像发布、生产 `.output` 空库启动验证记录 | compose `read_only`/资源限制评估、容器启动冒烟纳入验证/CI、备份恢复演练、部署/升级/迁移/回退文档、反向代理 `TRUSTED_PROXIES`/`client_max_body_size` 指引、发布 checklist（不自动发布） |

### 2.2 阶段 2 残余与已知边界（来源：`todo.md` 2A–2F、安全复核、阶段 1 收口记录）

| 来源 | 残余/边界 | 影响 | 建议归属 |
| :--- | :--- | :--- | :--- |
| 安全复核 Round 2 warning 1 | `/api/feeds/import` 未认证请求仍可在认证前缓冲最多 16MiB（body-limit 已在 origin/rate-limit 之后，但认证在 handler 内） | 未认证并发内存放大面 | 3S-A |
| 安全复核 Round 2 warning 2 | 限流为单实例内存实现；`TRUSTED_PROXIES` 未正确配置时代理后共享桶可用性风险；未知 `/api/auth/<随机路径>` 仍可建桶 | 多实例与代理部署约束 | 3S-A + 文档（多实例 Redis 暂缓） |
| 安全复核 M-05（残余） | 默认开放注册，可配 `DISABLE_REGISTRATION=true` | 公网部署暴露面 | 裁定（建议保持默认 + 文档） |
| 安全复核 M-08（残余） | OPML 导入未事务化、无每用户订阅总数上限 | 部分失败不一致/配额滥用 | 3S-A |
| 安全复核 M-12（残余） | compose 未设置 `read_only`/资源限制 | 容器最小权限与资源边界 | 3D（评估后决定） |
| 2A/2B 验证边界 | 未连接真实 PostgreSQL/MySQL；MySQL 双引号标识符/`key` 保留字/表达式默认值风险未实证 | 跨引擎支持声明不可靠 | 3C（真实容器验证） |
| 2C 残余 | AI 摘要默认重试退避累计超 1h 且可能受队列 10 分钟超时影响；分类分段部分成功仍写回部分标签；regular 批量保存位于单篇隔离外；HookLog 关联文章未二次按 userId 过滤 | 结果/隔离一致性 | 3S-A |
| 2D 残余 | 同 URL 并发下载 `.part` 竞态；autoRemove 后 Resource 状态未同步且 qBittorrent 实例绑定不足；`add` 200 `Fails.`/会话过期重登未处理；引用保护按 URL 包含非成功记录与跨用户 skip 复用 path；已存在文件分支未二次校验 `maxFileSize`；未知大小轮询耗尽仍为 unknown | 下载/资源数据一致性、越权边界 | 3S-A |
| 2E 残余 | 公开路由未绑定用户检查早于 key 比较导致错误文案可区分；XML 序列化未过滤 XML 1.0 非法控制字符；缓存为单实例内存、重启失效 | 信息暴露/兼容性 | 3S-A |
| 2F 残余 | 4 页面错误态与空态未互斥；Hook 表单“留空保留密钥”提示与编辑态必填校验冲突；`/hook-logs` 缺 hook/feed 筛选；表单校验失败/未登录跳转/错误态 E2E 不足；日志 E2E 需等待终态；个人中心改密成功路径 E2E 缺失 | 交互质量与回归保障 | 3S-B |
| 阶段 1/2 遗留 | Playwright 仅 Chromium；API 错误消息中文硬编码无错误码/Accept-Language；`AGENTS.md` 当前阶段未同步；`migration.md` 矩阵调研基线时过时（本轮已同步 §4–§7） | 测试矩阵/客户端本地化/文档准确性 | 3S-B / 文档授权 |
| 文档同步 | `AGENTS.md` 当前阶段写“阶段 2 待启动”（修改需用户授权）；`migration.md` 其余细节随实施持续更新 | 事实源漂移 | 用户授权后在 3S-B/阶段 3 立项时同步 |

## 3. 下阶段方向与候选方案对比

### 3.1 候选方案

| 方案 | 范围 | 优点 | 代价/风险 | 结论 |
| :--- | :--- | :--- | :--- | :--- |
| A：仅按原 3A→3B→3C→3D | 不做 3S 残余收敛，直接管理端/账号/迁移/交付 | 与既有四阶段编号完全一致；估算最小（原方案口径 12–20 人日，细化分片 12–18.5 人日） | 已知安全残余与数据一致性边界带入管理端/迁移；迁移/管理端验收会被旧问题干扰 | 不推荐单独采用；3S 可与 3A 合并为同一迭代 |
| **B：3S 预先收敛 + 3A→3B→3C→3D（推荐）** | 先 2 个残余加固切片（3S-A/3S-B），再原阶段 3 四切片 | 先清掉 16MiB 缓冲/限流/导入事务/下载竞态/错误本地化等已知边界，降低管理端与迁移返工；仍复用原 3A–3D 编号 | 增加约 3–5 人日；需用户确认残余清单中的裁定项 | **推荐** |
| C：先 3C 旧库迁移，提前演练 | 跳过 3A/3B 先做迁移 | 尽早验证旧库样本与兼容 URL | 缺少管理端/账号模型裁定，Auth0 账号映射需返工；无 admin 页查看导入用户；风险最高 | 可在 3B 后提前并行，但不建议作为首切片 |
| D：暂缓阶段 3，先做阶段 4 AI 或性能专项 | 4A/4B 或可观测性/性能优化 | 可能有新体验 | 阶段 3 是首个可承接旧版的发布候选（M3）；AI 可选且依赖阶段 2；跳过后无法交付/迁移 | 不推荐；AI 保留在阶段 4 待选 |

### 3.2 推荐范围与非目标

- **推荐范围**：方案 B（3S-A → 3S-B → 3A → 3B → 3C → 3D）；每切片独立验收、独立 Review Gate；阶段 3 以“可承接旧版的发布候选（M3）”为目标，但**首个公开发布仍需用户单独确认**。
- **非目标**：
  - 不做阶段 4 的 4A 阅读页 AI 摘要/翻译入口、4B 自然语言规则草稿；不重复旧 AI Hook（已在阶段 2 完成）。
  - 不做旧 REST API 全量兼容层（旧 `/api/hook`、`/api/webhook-log`、`/api/custom-query` 等不默认兼容；仅保留 `/api/custom-query/rss/:id?key=` 与旧 UI 路由重定向；如确有外部调用方再单列别名层）。
  - 不做独立 AI 对话/工作流编排/多 Agent/MCP 平台；不做新 UI 设计系统重做；不做 TS7 升级；不引入与阶段目标无关的大版本依赖升级。
  - 不做自动发布/npm 发包/自动合并或关闭 PR；多实例共享限流/队列（Redis）默认仅文档化，待明确多实例需求后另立切片。
  - 不修改 `AGENTS.md`/`.env`（除用户明确授权与安全流程外）；不跨仓库改动。

## 4. 推荐架构与实施要点

### 4.1 管理端（3A）

- **权限边界**：沿用已采纳决策——`/admin/*` 页面与 `/api/admin/*` 仅 `role === 'admin'` 可访问；普通用户路由跳转/403、API 403、侧栏不显示；admin 对普通业务数据（feeds/hooks/custom-queries 等）**不默认跨用户读写**；仅用户管理/系统信息/日统计为全局管理能力。
- **最小管理 API（建议路径，最终以实现为准，遵循 `docs/standards/api.md`）**：
  - `GET /api/admin/users`（分页/搜索/角色过滤）、`GET /api/admin/users/:id`、`POST /api/admin/users`、`PUT /api/admin/users/:id`（角色/名称/禁用等）、`DELETE /api/admin/users/:id`；禁止删除自己/最后一个管理员；响应不含密码哈希/token；危险操作二次确认与日志。
  - `GET /api/admin/system`（OS/Node/进程/数据库类型与版本等基础信息，**脱敏**：不返回密钥、连接串凭据、环境变量原文）；`POST /api/admin/system/sqlite-vacuum`（仅 `DATABASE_TYPE=sqlite` 可执行，非 SQLite 返回明确 400）；`POST /api/admin/system/disable-empty-feeds`（按用户或全局空订阅处理需在实现前明确语义与审计记录）。
  - `GET /api/admin/daily-count`（日期范围/分页）、`POST /api/admin/daily-count/re-count`（`dayNum` 上限校验，幂等，旧 `dailyCountByDate` 语义对齐）。
- **DailyCount 统计**：新增 `DailyCountService`（按日期聚合 article/resource/webhookLog/feed/category/hook/customQuery/proxyConfig/user 计数，取最大值/幂等 upsert，对齐旧 `dailyCountByDate`），接入 Nitro 每日任务（对齐旧每日 01:00 统计）并支持管理端重算；补时区（`TZ`/`Asia/Shanghai`）与幂等测试。
- **UI**：`pages/admin/{users,system,daily-count}.vue` + `components/admin/*`，caomei-ui + i18n（新增 admin 模块词条）+ 桌面表格/移动卡片 + 暗色/三态主题 + axe 基线；侧栏管理分组改为实际链接（仅 admin 可见）。

### 4.2 账号/认证补齐（3B）

- OIDC/Auth0 优先评估 Better-Auth 1.7.31 的 `socialProviders` 通用 OAuth 或 `genericOAuth`/OIDC 插件能力（实施前查官方文档并做本地 mock Provider spike）；环境变量（例如 `OIDC_ISSUER`/`AUTH0_DOMAIN`/`AUTH0_CLIENT_ID`/`AUTH0_CLIENT_SECRET` 等，具体以 Better-Auth 配置为准）未配置时不显示/不启用第三方登录，保持密码登录可用。
- 账号绑定规则：同 provider+subject 幂等绑定；邮箱已存在但未绑定时的合并策略需明确（默认不自动按邮箱合并，避免账号接管；提供清晰错误提示/引导）；禁止覆盖已绑定账号；不记录/回显 token。
- 个人中心补齐可编辑字段（至少名称；邮箱修改/验证、密码重置依赖邮件通道，按 §7 裁定决定是否纳入）；`demo` 模式仅在用户确认需要时以环境开关/受限标记实现，默认关闭，不新增第三角色模型（除非用户明确要求）；旧 `User.accessToken`/API Token 按 §7 #13 裁定，默认不迁移、不提供旧 API Token 语义。
- 测试：本地 mock OIDC/OAuth Provider（不访问真实外网/真实 Auth0），覆盖回调、state/错误、冲突账号、禁用开关；E2E 登录页按钮显隐与密码登录回归；安全边界（CSRF/state、回调 URL 校验、密钥脱敏）。

### 4.3 旧库迁移与兼容（3C）

- **迁移方向**：沿用已采纳决策 ①：离线迁移 CLI + 新建库导入 + 旧实例只读回退；**不修改源库**；保留 `CustomQuery.key` 与 `/api/custom-query/rss/:id?key=` 契约；旧 REST API 不默认全量兼容（可选别名层待用户确认）。
- **ID 策略（3C 已按推荐默认 A 实施）**：A 保留旧数值 ID 作为字符串主键（`BaseEntity` 已支持，URL/外键最简）；B 生成新雪花 ID + `legacy_id` 映射表 + 兼容查询层。`docs/design/database.md §10` 已在 3C 同步为“保留旧 ID 字符串”；真实生产旧库迁移仍需人工确认并在备份副本上执行。
- **迁移清单与顺序**：User（username→name、roles[]→role 最高权限、password 哈希兼容评估/重置流程、auth0Id→Account、accessToken/API Token 默认不迁移并在报告注明）、Category、ProxyConfig（凭据需掩码/迁移策略确认）、Feed（category 映射、cron/全文开关）、Article（isRead 映射、GUID 非唯一、附件字段）、Hook（config JSON 兼容校验）、CustomQuery（scope/format/key/关联）、连接表 `feed_hooks`/`feed_custom_queries`/`category_custom_queries`/`hook_log_articles`、Resource、DailyCount、HookLog（`webhook_log` 更名）；按依赖顺序导入，记录行数/跳过/失败/对账。
- **CLI 约定**：`scripts/migrate-legacy.ts`（或 `scripts/migrate/`，支持 `--source`/`--target`/`--dry-run`/`--report`/`--backup`；纯函数拆分便于 Vitest；不读取/打印真实密钥；报告脱敏）；重复执行幂等/可回滚/备份恢复演练；旧 fixture（合成数据，无真实用户）放在 `tests/fixtures/legacy-db/`。
- **兼容层**：旧 UI 路由 301/302 重定向（`/feed`→`/feeds`、`/category`→`/categories`、`/article`→`/articles`、`/hook`→`/hooks`、`/webhook-log`→`/hook-logs`、`/custom-query`→`/custom-queries`、`/proxy-config`→`/proxy-configs`、`/resource`→`/resources`、`/admin/user`→`/admin/users`、`/admin/system`→`/admin/system`、`/admin/daily-count`→`/admin/daily-count` 等，保留 locale 前缀）；旧环境变量映射表与兼容读取（`DATABASE_HOST/PORT/USERNAME/PASSWORD/DATABASE` → `DB_HOST/DB_PORT/DB_USER/DB_PASSWORD/DB_NAME`；`SESSION_SECRET`→`BETTER_AUTH_SECRET`；`BASE_URL`→`BETTER_AUTH_URL`；`ENABLE_REGISTER`→`DISABLE_REGISTRATION`（语义反转需谨慎）；`AUTH0_*`→新 OIDC env；`RESOURCE_DOWNLOAD_PATH`/`LOG_SAVE_DAYS`/`RESOURCE_SAVE_DAYS`/`REVERSE_TRIGGER_LIMIT`/`HOOK_LIMIT_MAX`/`NOTIFICATION_LIMIT_MAX`/`DOWNLOAD_LIMIT_MAX`/`AI_LIMIT_MAX`/`BIT_TORRENT_LIMIT_MAX`/`CACHE_EXPIRE` 等已对齐，具体以实施时逐项核对为准）；`docs/usage.md` 更新迁移指南与回退说明。
- **真实数据库验证**：在可用 Docker 环境启动 `postgres`/`mysql`（或用户提供实例），执行全部迁移 + 迁移脚本 smoke；修复 MySQL 双引号标识符/`key` 保留字/表达式默认值分支；将结果与未实测边界记录到 2A/3C 文档。

### 4.4 交付（3D）

- Docker/Compose：评估并（若通过）启用 `read_only` 根文件系统 + `tmpfs`/卷挂载（SQLite WAL 与下载目录需保持可写，需实测）；资源限制示例/默认值按用户裁定；保持非 root/`HEALTHCHECK`/必需密钥；容器启动冒烟（空 SQLite 启动、`/api/health`、注册/登录、迁移）纳入本地/CI 验证或文档化手动步骤；多架构发布流程保持现状。
- 文档：`docs/usage.md` 补充部署/升级/旧库迁移/回退/备份恢复/反向代理（`TRUSTED_PROXIES`、`client_max_body_size`、HTTPS）与公网部署安全建议（`DISABLE_REGISTRATION` 等）；`docs/guide/` 可增迁移演练指南。
- 发布 checklist（不自动执行）：CI 全绿、全量测试/E2E/a11y、安全审计/Review Gate、备份与回滚演练、版本号/CHANGELOG/semantic-release 配置确认、镜像标签与多仓库确认、首个发布需用户明确授权。

## 5. 切片拆分、验收、依赖、风险、安全边界与估算

### 5.1 3S-A 阶段 2 后端残余与安全加固（1.5–2.5 人日）

| 维度 | 内容 |
| :--- | :--- |
| 范围 | ① `/api/feeds/import` 未认证 body 预检（读 body 前认证/路由守卫），补 `readStreamWithLimit` aborted/close 测试；② 限流未知 `/api/auth/*` 桶收敛 + `TRUSTED_PROXIES` Docker 场景文档示例（不引入 Redis）；③ OPML 导入事务化 + 每用户订阅总数上限（建议默认 500，可配置，待 §7 确认）；④ AI 摘要重试上限/退避与队列 10 分钟超时对齐、分类分段仅在完整成功时落库或标注部分失败、regular 批量保存按单篇隔离、HookLog 关联文章二次按 `userId` 过滤；⑤ 下载 `.part` 并发互斥、autoRemove 状态同步与 qBittorrent 实例校验、`Fails.`/会话过期处理、引用保护仅成功资源与跨用户路径保护、已存在文件 `maxFileSize` 复核、未知大小轮询耗尽状态；⑥ CustomQuery 公开路由 key 校验顺序与统一不可区分错误、XML 1.0 非法控制字符清洗 |
| 建议文件映射 | `server/middleware/{zz-body-limit,rate-limit}.ts`、`server/utils/body-limit.ts`、`server/api/feeds/import.post.ts`、`server/services/hook-engine.service.ts`、`server/services/executors/{ai-summary,regular}.executor.ts`、`server/services/hook-log.service.ts`、`lib/outbound/download.ts`、`server/services/{resource.service,qbittorrent.client}.ts`、`server/services/executors/{download,bit-torrent}.executor.ts`、`lib/custom-query/serializers.ts`、`server/services/custom-query.service.ts`、对应测试 |
| 验收标准 | 未认证 `/api/feeds/import` 不再缓冲大请求体（测试断言 401/413 与内存/顺序证据）；导入超配额/失败回滚可验证；上述残余各有回归测试；定向测试 + 全量 `test`/`lint`/`typecheck`/`build`/`check` 通过；独立 Review Gate Pass |
| 依赖 | 阶段 2 已完成代码与测试基线；不依赖 3A/3B |
| 风险与缓解 | 中间件顺序/认证调整可能影响现有集成测试：先写失败复现测试，保持旧响应契约；下载/队列改动易回归：沿用 mock 服务与定向测试；不扩大为多实例/Redis 改造 |
| 安全与权限边界 | 不降低限流/SSRF/脱敏/密钥保护强度；隐藏 key、不打印真实密钥；仅本地 mock 外部服务；不引入凭据泄露；保持严格 userId 隔离 |
| 测试与验证 | 新增/更新单测与集成测试；`pnpm install --frozen-lockfile`、`check`、`lint`、`typecheck`、`test`、`build`；无 UI 变更注明 V 跳过 |
| 估算 | 1.5–2.5 人日 |

### 5.2 3S-B 错误码本地化、前端/E2E 与文档收敛（1.5–2.5 人日）

| 维度 | 内容 |
| :--- | :--- |
| 范围 | ① 稳定错误码与 API 错误消息本地化基线（`Accept-Language`/默认中文回退；先覆盖 400/401/403/404/409/413/429/500 与校验错误，响应 envelope 兼容，不泄露内部细节）；② 2F 残余：错误态/空态互斥、Hook 表单密钥提示与校验一致、`/hook-logs` hook/feed 筛选、补表单校验失败/未登录跳转/错误态 E2E、日志 E2E 等待终态、个人中心改密成功路径 E2E；③ 文档状态同步（用户授权后同步 `AGENTS.md` 当前阶段；同步 `docs/plan/migration.md` 阶段 2/3 状态与阶段 3 切片指针；`docs/usage.md` 功能状态补充） |
| 建议文件映射 | `server/utils/{errors,api-response}.ts`、`server/error-handler.ts`、`server/middleware/`、`i18n/locales/{zh-CN,en-US}/`、`pages/{hooks,hook-logs,personal}.vue`、`components/hook-logs/*`、`tests/e2e/{stage2,a11y-theme-i18n,auth-shell}.spec.ts`、`docs/plan/migration.md`、`AGENTS.md`（需授权）、`docs/usage.md` |
| 验收标准 | 错误响应在 `zh-CN`/`en-US` 下返回对应文案且不泄露堆栈/密钥；错误码本地化单测；2F 残余修复有 E2E/单测覆盖；`check:i18n` parity 通过；E2E/a11y/视觉验证通过；文档链接与事实一致；独立 Review Gate Pass |
| 依赖 | 3S-A（顺序建议）；可与 3A 并行但需 E2E 基线稳定 |
| 风险与缓解 | 错误文案变更影响既有断言/客户端：保留 envelope 字段与默认中文，新增本地化层；E2E 时间敏感：等待终态/避免固定 sleep；UI 改动需真实浏览器验证 |
| 安全与权限边界 | 错误响应不回显内部路径/堆栈/凭据；不改变鉴权规则；UI 改动遵守 caomei-ui/i18n/a11y 规范；不改 `.env`/密钥 |
| 测试与验证 | 单元/API 集成/E2E（含新增用例）、`test:a11y`、`stage2-visual`、`lint`/`typecheck`/`build`/`check`/`lint:md`/`docs:build`、UI 浏览器证据 |
| 估算 | 1.5–2.5 人日 |

### 5.3 3A admin-only 管理端与日统计（3–4 人日）

| 维度 | 内容 |
| :--- | :--- |
| 范围 | `/admin/users`、`/admin/system`、`/admin/daily-count` 页面与 `components/admin/*`；`middleware/admin.ts`/页面守卫（普通用户拒绝、API `requireAdmin`）；用户管理 CRUD（自删/最后管理员保护、响应脱敏）；系统信息（脱敏）、SQLite vacuum（仅 SQLite）、空订阅清理；`DailyCountService` 聚合/重算/每日任务 + 管理 API；侧栏管理分组真实链接；admin 模块双语词条；E2E/axe/视觉证据 |
| 建议文件映射 | `middleware/admin.ts`、`pages/admin/{users,system,daily-count}.vue`、`components/admin/*`、`server/api/admin/**`、`server/services/daily-count.service.ts`、`server/tasks/daily-count.ts`、`nuxt.config.ts`（scheduledTasks）、`server/utils/session.ts`（复用 `requireAdmin`）、`i18n/locales/{zh-CN,en-US}/admin.json`、`i18n/config/locale-registry.ts`、`components/layout/app-sidebar.vue`、`tests/e2e/admin.spec.ts` |
| 验收标准 | 普通用户访问 `/admin/*` 与调用管理 API 均被拒（路由跳转/403，导航不显示）；admin 可管理用户/查看系统/重算日统计；危险操作确认与日志、无秘密泄露；日统计按日期幂等（重复重算结果一致、时区正确）；桌面/移动/浅深/中英文/a11y 通过；独立 Review Gate Pass |
| 依赖 | 3S-A（建议）、阶段 1 认证/布局/词条、阶段 2A `DailyCount`/`User`/`Account` 实体 |
| 风险与缓解 | 权限边界回归：新增普通用户拒绝/越权/导航隐藏测试；vacuum 锁库：仅 SQLite、显式确认、超时/错误处理；日统计并发/重复：唯一约束/upsert/幂等测试；用户删除关联数据：明确级联/保留策略与确认 |
| 安全与权限边界 | 严格 admin-only；admin 不默认跨用户读写业务数据；不返回密码哈希/token/env 原文；SQLite vacuum 仅 SQLite 且管理员显式触发；所有写接口 Origin/限流/CSRF 既有保护不削弱 |
| 测试与验证 | 服务/API 集成测试、E2E（admin/普通用户/移动端）、a11y、视觉截图、`lint`/`typecheck`/`build`/`check`、`docs:build`/`lint:md`、UI 浏览器验证 |
| 估算 | 3–4 人日 |

### 5.4 3B 认证/账号补齐（2–3.5 人日）

| 维度 | 内容 |
| :--- | :--- |
| 范围 | 可选 OIDC/Auth0 登录：Better-Auth 1.7.31 兼容方案 spike（genericOAuth/OIDC 插件或 socialProviders，实施前查官方文档），环境变量开关 + 登录/注册入口按配置显隐；账号绑定/邮箱冲突规则（不自动按邮箱合并/不覆盖已绑定账号）；个人资料编辑（名称，必要时头像/邮箱按裁定）；邮箱验证/密码重置仅在提供邮件通道且用户确认时纳入；`demo` 模式默认不做（按裁定） |
| 建议文件映射 | `lib/auth.ts`、`lib/auth-client.ts`、`server/utils/config.ts`、`.env.example`、`pages/login.vue`/`pages/register.vue`/`pages/personal.vue`、`i18n/locales/{zh-CN,en-US}/auth.json`、`tests/unit/auth/*`、`tests/e2e/auth-shell.spec.ts`、mock OIDC Provider 测试夹具 |
| 验收标准 | 未配置第三方登录时 UI/行为与现状一致（密码登录回归通过）；配置后可用 mock OIDC Provider 完成登录/绑定/冲突场景；状态与回调校验、错误不泄露密钥；个人资料可保存；配置/文档更新；独立 Review Gate Pass |
| 依赖 | 3A（可选并行）；Better-Auth 1.7.31 实际 API 核实；3C 的 Account 映射；§7 裁定 |
| 风险与缓解 | Better-Auth OIDC/第三方插件 API 不兼容或未文档化：先 spike，阻塞则保留密码登录并记录未完成项；真实 Auth0 凭据不可用于测试：全部 mock；账号合并误接管：默认不自动合并 + 冲突错误；不改现有认证失败语义 |
| 安全与权限边界 | state/PKCE/redirect 校验按库能力核实；不打印/回显 client secret/token；邮箱未验证处理明确；不改变普通用户权限隔离；不新增角色（除非用户明确要求） |
| 测试与验证 | 单测/集成（mock provider）、E2E（开关显隐/密码登录回归/个人资料）、`check:i18n`、`lint`/`typecheck`/`build`、UI 验证（若 UI 变化） |
| 估算 | 2–3.5 人日（仅 OIDC + 资料编辑取下限；含邮件验证/密码重置/演示模式按裁定增加） |

### 5.5 3C 旧库迁移与兼容（5–8 人日）

| 维度 | 内容 |
| :--- | :--- |
| 范围 | 只读旧库迁移 CLI（SQLite/MySQL/PostgreSQL 源 → 新库；`--dry-run`/报告/备份与回滚指引/幂等）；旧 fixture + 迁移单测/集成测试；字段与连接表映射（用户/角色/密码/Account、分类/订阅/文章、Hook/CustomQuery/关联、Proxy/Resource/HookLog/DailyCount）；ID 策略按 §7 裁定；`CustomQuery.key`/URL 与公开路由保持；旧 UI 路由重定向；旧环境变量映射与文档；真实 PostgreSQL/MySQL 容器迁移验证与 MySQL 语法风险修复；迁移指南与回退说明 |
| 建议文件映射 | `scripts/migrate-legacy.ts`（及 `scripts/migrate/*` 纯函数）、`tests/fixtures/legacy-db/*`、`tests/integration/migration.spec.ts`、`server/middleware/legacy-routes.ts`（或 `routeRules`）、`nuxt.config.ts`、`docs/usage.md`、`docs/plan/migration.md`、`.env.example`、`server/database/index.ts`（若补充 env 兼容映射） |
| 验收标准 | 对合成旧库 fixture `--dry-run` 报告 0 条未解释丢失；正式导入目标库后旧用户可登录或给出明确一次性重置流程；旧 Hook 配置可解析打开、旧 CustomQuery URL（原 id+key）输出正确 RSS/Atom/JSON；旧 UI 路由重定向生效；源库全程只读未修改；备份/回滚演练步骤可复现；PostgreSQL/MySQL 实测结果记录（无实例则明确阻塞/边界）；独立 Review Gate Pass |
| 依赖 | 3A/3B（用户/账号/管理页可验证导入结果）；阶段 2 实体/迁移；§7 裁定（ID 策略/源库范围/密码与账号合并） |
| 风险与缓解 | 最高风险：ID/密码哈希/多对多/JSON/文件路径。缓解：fixture 先测、dry-run 对账、事务/分批、备份与只读回退、样本演练前不切正式库；MySQL 语法风险：容器实测 + 单独分支；密码哈希不兼容：一次性重置流程；失败时保留旧实例运行并登记阻塞，不静默丢数据 |
| 安全与权限边界 | 源库只读、不打印真实密钥与密码；报告脱敏；迁移脚本不自动随应用启动执行；保留用户密码哈希/凭据的存储边界（代理 URL 掩码展示需求与迁移明文存储边界需在实现前核对）；不修改旧库/不删除旧数据 |
| 测试与验证 | 纯函数单测、fixture 集成迁移测试、重定向/环境变量测试、PostgreSQL/MySQL 容器 smoke（可用时）、全量 `test`/`lint`/`typecheck`/`build`/`check`、`lint:md`/`docs:build` |
| 估算 | 5–8 人日 |

### 5.6 3D 交付与发布准备（2–3 人日）

| 维度 | 内容 |
| :--- | :--- |
| 范围 | Docker/Compose 加固评估与实施（`read_only` + `tmpfs`/卷权限实测、资源限制、非 root/healthcheck/必需密钥保持）；容器启动冒烟（空 SQLite 启动、迁移、健康检查、注册/登录）纳入验证或文档化步骤；备份/恢复演练与回退说明；`docs/usage.md`/指南补充部署/升级/迁移/反向代理/公网安全章节；发布 checklist（semantic-release 命令保持不在本次自动启用） |
| 建议文件映射 | `Dockerfile`、`docker-compose.yml`、`.dockerignore`、`.github/workflows/{test,docker}.yml`（如加冒烟/路径过滤）、`docs/usage.md`、`docs/guide/*`、`tests/unit/security/hardening.test.ts` |
| 验收标准 | `docker compose config` 合法；容器可启动并通过健康检查/迁移/注册登录 smoke；备份恢复演练步骤可复现；文档门禁通过；全量质量门通过；独立 Review Gate Pass；**不自动触发 Release/npm 发布** |
| 依赖 | 3A–3C（尤其 3C 迁移文档）；Docker 环境可用性；§7 发布授权 |
| 风险与缓解 | `read_only` 导致 SQLite WAL/下载目录/临时文件写入失败：先本地实测，失败则保持非只读并文档说明；本地 Docker 网络/APK 源超时：记录环境限制，不伪造成功；发布配置误触发：保持 release 命令注释，仅提交发布的文档 checklist |
| 安全与权限边界 | 镜像不包含 `.env`/`.data`/密钥；非 root；compose 必需密钥变量；不打印凭据；不推送镜像/不发版除非用户明确授权 |
| 测试与验证 | `docker compose config`、Docker build/run smoke（可用时）、`tests/unit/security/hardening.test.ts`、全量 `test`/`lint`/`typecheck`/`build`/`check`、`lint:md`/`docs:build` |
| 估算 | 2–3 人日 |

## 6. 测试、验证矩阵与 Review Gate

- **每切片最低验证**：`pnpm install --frozen-lockfile`、`pnpm run check`、`pnpm run lint`（0 error；警告不增超阈值）、`pnpm run typecheck`、`pnpm run test`（受影响范围；涉及 Hook/迁移/管理/认证按规范全量）、`pnpm run build`；文档改动加 `pnpm run lint:md`、`pnpm run docs:build`、`git diff --check`。
- **UI 切片（3S-B/3A/3B）**：`pnpm run test:e2e`、`pnpm run test:a11y`、`stage2-visual`/新增 admin E2E，按 `ui-validator` 做真实浏览器验证（3 视口 × 浅/深 × 中/英、无横向溢出、axe 无 serious/critical），截图/记录存 `artifacts/ui-validation/`；无可见 UI 影响切片注明“V 跳过：无 UI 影响”。
- **安全敏感切片（3S-A/3A/3B/3C）**：独立 `security-guardian`/安全审查关注 SSRF/限流/鉴权/密钥脱敏/迁移只读/路径校验；代码实施后独立 Review Gate（`code-reviewer`/`code-quality-auditor`）Pass 且 blocker 清零，记录存 `artifacts/review-gate/<date>-phase3-<slice>.md`；自审不替代独立审查。
- **提交与发布**：中文 Conventional Commits（`fix`/`feat`/`docs`/`test`/`chore`）；不 force、不 `--no-verify`；不自动发布；推送后监控 CI 全部工作流至终态。
- **证据与边界**：外部服务（OIDC/qBittorrent/AI/通知/旧库源）全部本地 mock 或合成 fixture；不读取真实密钥；PostgreSQL/MySQL/旧样本验证范围与未覆盖边界在验收记录明确写出。

## 7. 前置条件与待用户裁定项

### 7.1 执行前置条件

1. 用户确认本规划方向与 §7.2 裁定项后，才在 `docs/plan/todo.md` 登记阶段 3 切片并开始实施（本轮不立项）。
2. 基线 `dbe8c76` 工作区干净、CI 4 工作流 green；实施前再次 `git fetch` 确认远端未分叉。
3. 旧库迁移切片（3C）启动前：确认是否提供脱敏旧库样本（SQLite/MySQL/PG 任一）；如无真实样本，使用合成 fixture + 旧实体 schema 证据做 dry-run 验收并明确边界。
4. 若需要真实 PostgreSQL/MySQL 验证：确认可用 Docker 环境或提供临时实例（不写生产库）；若均不可用，按未实测边界记录并评估是否可宣称支持。
5. 发布相关：3D 仅准备文档/checklist，不自动触发 `Release`/npm/镜像推送需另行确认；发布前须完成安全审计与用户明确授权。

### 7.2 待用户裁定项（含推荐默认）

> 2026-12-24 用户授权阶段 3 推进时仅采纳不改变安全/权限/外部承诺的推荐默认（#6 残余收敛前置、#7 每用户订阅上限默认 500 可配置、#8 单实例限流仅文档化不引 Redis、#11 不授权发布、#12 视为待用户另行授权；`AGENTS.md` 未修改）；3S/3A/3B/3C 已按推荐默认实施：#1 旧库 ID 保留字符串、#2 迁移源库/MySQL/PG 在 3C 本地容器实测、#3 admin 边界、#4 OIDC 范围、#13 旧 accessToken 默认不迁移；真实生产旧库迁移执行、真实 OIDC 凭据联调、#5 demo/#9 时序/#10 浏览器矩阵、发布授权等未明确项保持待裁定/待人工确认。

| # | 议题 | 选项 | 推荐默认 | 影响 |
| :---: | :--- | :--- | :--- | :--- |
| 1 | 旧库主键策略 | A 保留旧数值 ID 为字符串主键；B 新雪花 ID + `legacy_id` 映射 + 兼容查询层 | **A**（`BaseEntity` 已支持，URL/关联最简；需同步修正 `database.md §10` 的“自增→雪花”描述） | 决定 3C 迁移复杂度与 CustomQuery/旧链接兼容 |
| 2 | 旧库迁移源/目标范围 | A 支持 SQLite/MySQL/PostgreSQL 三种源；B 仅 SQLite 先行 | **A**（按旧功能矩阵；真实 PG/MySQL 用容器验证；无法实测则记录边界） | 3C 工作量与测试环境 |
| 3 | Admin 权限边界 | A admin-only 管理页 + 业务数据仍按 `userId` 严格隔离；B admin 可跨用户读写业务数据 | **A**（沿用 2026-12-21 决策 ③；旧管理员跨用户行为差异在迁移说明写明） | 安全面与 API 设计 |
| 4 | OIDC/Auth0 与账号范围 | A 可选 OIDC/Auth0 登录 + 个人资料编辑；B 额外含邮箱验证/密码重置（需邮件通道）；C 暂缓 OIDC | **A**（OIDC 可配置开关 + mock 测试；邮件能力待确认 SMTP 后再定，避免无邮件通道的伪功能） | 3B 范围与登录体验 |
| 5 | `demo` 模式 | A 暂不实现，仅文档说明可选受限账号/env 策略；B 阶段 3B 实现 `DEMO_MODE` 受限只读账号 | **A**（不新增角色/权限分叉；演示站有需求再单列） | 认证模型复杂度 |
| 6 | 阶段 2 残余是否前置 | A 作为 3S-A/3S-B 前置切片纳入阶段 3；B 仅登记 backlog 后置 | **A**（先清理已知安全/一致性边界，降低管理端与迁移返工） | 阶段 3 总工时 +3–5 人日 |
| 7 | 注册默认与订阅上限 | A 保持默认开放注册 + `DISABLE_REGISTRATION` 文档；3S-A 增加每用户订阅上限默认 500（可配）；B 默认关闭注册；C 不设上限 | **A**（保持自托管默认可用，公网部署建议关闭；上限值可调整） | 安全/可用性 |
| 8 | 限流单实例与 Redis | A 阶段 3 保持单实例内存限流并完善文档/测试，Redis 另列 backlog；B 阶段 3 引入 Redis 共享限流/缓存 | **A**（避免引入外部依赖与部署门槛；多实例需求出现再立项） | 部署形态与依赖 |
| 9 | PG/MySQL 实测与错误本地化时序 | A PG/MySQL 容器验证放 3C，API 错误本地化放 3S-B；B 两者后置到 3D | **A**（迁移前确认跨引擎，本地化随 3S-B 一次收口） | 3C/3D 依赖与前端文案 |
| 10 | 浏览器测试矩阵 | A 阶段 3 保持 Chromium；B 增加 Firefox/WebKit | **A**（Firefox/WebKit 登记 backlog；如发布前要求再补） | 测试成本与兼容覆盖 |
| 11 | 发布授权 | A 3D 仅准备发布 checklist，不发版，后续单独确认；B 3D 完成后允许按 checklist 发布 | **A**（当前 `Release` 命令保持注释；任何发布需用户明确指令） | 发布流程与风险 |
| 12 | `AGENTS.md` 同步授权 | 是否允许在阶段 3 立项/收口时同步 `AGENTS.md` 当前阶段与残余说明 | **授权同步**（仅事实性阶段状态同步，不改变规范条款） | 文档事实源一致性；未授权则保持不动 |
| 13 | 旧 `User.accessToken`/API Token | A 不迁移旧 `accessToken`，不提供旧 API Token 语义（旧 REST API 不默认兼容）；B 保留并实现 API Token 兼容能力 | **A**（迁移报告注明“有意不迁移”；如确有外部调用方再单列） | 3C 对账口径与认证范围 |

## 8. 与 backlog/编号及已完成记录的衔接

- **编号衔接**：原四阶段方案阶段 3 的 `3A`（管理端）、`3B`（认证/账号补齐）、`3C`（旧库迁移与兼容）、`3D`（交付）沿用不变；新增 `3S-A`/`3S-B` 仅作为阶段 3 前置残余收敛候选，不改变 3A–3D 定义与既有已完成 2A–2F 记录。
- **已完成记录**：阶段 1（S1.0–S1.4）与阶段 2（2A–2F）保持 `docs/plan/todo.md` 现有完成记录与 Review 证据不变；本草案不重写历史。
- **backlog 衔接**：阶段 1/2 状态更新为已完成；原“阶段 3”候选条目补充本草案链接与 3S 前置说明；阶段 2 残余登记为“待立项候选”（不写成进行中）；阶段 4（AI 友好）继续保留为可选后置候选；旧 Phase 3–6 历史条目保留并在阶段 3 收口/后续确认时按新定位归并，不强行删除。
- **文档指针**：`docs/plan/roadmap.md` 当前状态补充阶段 3 规划草案链接与“待确认未立项”；`docs/plan/todo.md` 顶部补充未立项指针（不新增 `[ ]` 执行任务）；`docs/plan/backlog.md` 登记候选与残余；`docs/README.md` 增加本草案链接；`docs/plan/drafts/2026-12-20-...four-stage...md` 增加阶段 3 规划指针；`docs/plan/migration.md` 同步阶段 2 已交付项为已迁移/部分完成并指向本草案（不夸大未实现项）。

## 9. 本轮执行范围与下一步

- **本轮仅文档**：新增本规划草案并更新规划指针/索引/backlog/todo/ROADMAP 候选登记与事实性状态同步；不改运行代码、依赖、锁文件、配置、数据库、`.env`、`AGENTS.md`（除非用户在本任务中明确授权；本任务未授权，暂不改 `AGENTS.md`，仅在文档中登记待授权项）；不立项、不推送触发发布。
- **文档验证**：`pnpm run lint:md`、`pnpm run docs:build`、`git diff --check`；独立 `code-reviewer` Review Gate Pass（无 blocker）。
- **下一步**：用户阅读本草案并确认 §7 裁定项后，将 3S-A/3S-B/3A/3B/3C/3D 正式登记到 `docs/plan/todo.md`，按顺序实施、每切片独立 Review Gate，文档与证据同步归档；不自动发布。

## 10. 证据索引（只读基线核对）

- 当前仓库：`package.json`、`pnpm-lock.yaml`、`tsconfig.json`、`nuxt.config.ts`、`Dockerfile`、`docker-compose.yml`、`.env.example`、`server/utils/{errors,api-response,session,config}.ts`、`server/error-handler.ts`、`server/middleware/*`、`server/api/**`、`server/entities/{user,daily-count,hook,hook-log,custom-query,resource,feed,article}.entity.ts`、`lib/auth.ts`、`lib/auth-client.ts`、`lib/rss/opml.ts`、`lib/hooks/filter.ts`、`pages/**`、`components/layout/app-sidebar.vue`、`tests/e2e/**`、`.github/workflows/*.yml`、`docs/plan/*`、`docs/design/{database,authentication}.md`。
- 规划与证据：`docs/plan/todo.md`（2A–2F 完成记录与验证边界）、`docs/plan/backlog.md`、`docs/plan/roadmap.md`、`docs/plan/migration.md`、`artifacts/review-gate/2026-12-22-phase2-*.md`、`artifacts/review-gate/2026-12-22-pre-push-security-remediation-review.md`、`artifacts/review-gate/2026-12-21-s1.2-s1.4-phase1-closeout.md`、`artifacts/ui-validation/2026-12-22-stage2-ui-validation.md`。
- 旧版只读参考：`/root/projects/rss-impact-server/src/controllers/{user,system,daily-count}/*`、`src/services/oidc/*`、`src/utils/oidc-detector.ts`、`src/db/models/*`、`docs/oidc-compatibility.md`、`docs/functionality-analysis.md`、`src/services/tasks/tasks.service.ts`（`dailyCountByDate`）；`/root/projects/rss-impact-web/src/router/index.ts`、`src/views/admin/*`。
- Git/CI 基线：`master @ dbe8c76`（2026-12-23），工作区干净；最近 push CI 工作流（Test/Publish Docker Image/Release/Run TODO to Issue）全部 success；阶段 2 与阶段 1 的完成/Review 记录见上列 `artifacts/` 文件。
