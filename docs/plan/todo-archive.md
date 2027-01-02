# RSS Impact Next 待办归档

## 2026-03 Phase 0（已归档）

- [x] 初始化 Nuxt 项目与 TypeScript。
- [x] 接入 ESLint、Vitest、Husky、Commitizen。
- [x] 提供最小页面与示例 API（`/api/test`）。
- [x] 提供服务端 API 基础测试样例。

> 归档说明：Phase 0 为项目启动阶段，目标为“可运行 + 可测试 + 可协作”。

## 2026-08 Phase 1（已归档）

- [x] 环境与配置：多环境环境变量校验（`zod` + `consola`）。
- [x] 数据库层：TypeORM 多数据库适配（SQLite 开发 / PostgreSQL 生产 / MySQL 生产）。
- [x] 统一响应：API 标准化 Result 包装器与全局错误处理。
- [x] 认证系统：Better-Auth 集成，提供基础 Email/Password 鉴权。
- [x] UI 与组件：PrimeVue 4 + Aura 主题，基础布局与暗黑模式。
- [x] 后台任务骨架：Nitro Tasks + 结构化日志（`server/tasks/ping.ts`）。
- [x] 用户 / 会话 / 账户实体（`server/entities/*`）。
- [x] 工程结构优化（参考 momei）：数据库层集中 `server/database/`、库代码 `lib/`、路由分层 `server/routes/`、测试就近放置、`@/` 路径别名统一。

> 归档说明：Phase 1 为工程基础设施阶段，目标为"可运行 + 可认证 + 可调度"。详细迁移对照见 [迁移方案](./migration.md)。

## 2026-08 Phase 2 迭代 1（数据模型与数据库，已归档）

- [x] **Category / Feed / Article / ProxyConfig 实体** (Priority: High)
  - [x] 按 [数据库设计文档](../design/database.md#33-rss-相关实体) 实现 `Category`、`Feed`、`Article`、`ProxyConfig` TypeORM 实体（雪花 ID 主键，对齐 [迁移方案](./migration.md) 数据模型映射）。
  - [x] 为 `Article` 建立 GUID 索引与 `feed_id + pub_date` 复合索引。
  - [x] 为 `Feed` 补充采集状态字段（`last_fetched_at`、`last_error_at`、`last_error_message`）。
  - [x] 编写初始迁移文件并验证 SQLite/Postgres 双引擎可执行。
  - [x] **验收标准**: `pnpm typeorm migration:generate` 与 `pnpm typeorm migration:run` 成功，实体 CRUD 通过测试。
  - [x] 附加：升级 TypeORM 至 1.x（v1.1.0），打通 ESM/TS/别名下的 CLI 迁移链路（`scripts/alias-loader.mjs` + `fix-migrations.mjs`），双引擎幂等验证通过。

> 归档说明：Phase 2 迭代 1 完成 RSS 数据模型与数据库层，提交 `9d9ae70`（TypeORM 1.1.0 升级 + 双引擎迁移基础设施），code-auditor 双分区 Pass，实体 CRUD 测试与 SQLite/Postgres 双引擎迁移验证通过。

## 2026-12 新定位承接 · 阶段 4（页面抓取阶段 A + 仓库卫生 D，已归档）

> 归档日期：2026-12-30；归档范围：组合 1（决策卡 `dec_4bb70b61`）全部可执行切片 A1–A6 与仓库卫生 D（D1/D3 完成、D2/D4/D5 保留待裁定/阻塞；Issue #31 已由机器人自动关闭）。**不引入浏览器 sidecar/Redis、不自动发布、未修改 `AGENTS.md`**。
> 完成提交：`f37cc26`（A3 异步队列/限流）、`6d06575`（A3 文档）、`aa39e64`（A4 字段/迁移）、`c85012d`（A4 队列状态/真实引擎校验）、`9c4a2db`（A4 文档）、`0ffc13b`（A5 Hook 等待/回退）、`27e25c9`（A5/A6 文档）；阶段关联前序提交：`a94caaf`/`ad3727b`（立项/D3）、`7c9e112`（A1/A2）、`c9dec10`（A1/A2 证据）、`34f71db`/`f58082f`（caomei-ui 1.9.1 维护）、`10003ac`（D1 domutils override）；后续 `6d2c08b` 为外部 Dependabot tar 升级。
> 收口验证：A1–A6/D1/D3 均有独立 Review Gate deep Pass（含 security-guardian，记录见 `artifacts/review-gate/2026-12-2*`/`2026-12-30-*`）；最终全量 `pnpm run test` 81 passed | 1 skipped（82 文件）/ 576 passed | 7 skipped（583 用例）；A4 真实 PG16/MySQL8.4 容器迁移 7 passed；A3/A4/A5 质量门 lint/typecheck/check/build/lint:md/docs:build/git diff --check 通过；UI 仅 caomei-ui 维护时 E2E 111 passed，A3–A6 无可见 UI 变更 V 跳过。
> 归档残余/待裁定：D2（Dependabot PR 同步/合并需远端授权，当前 6 个 open PR；Issue #31 已由 `github-actions[bot]` 于 2026-12-26 随 `c9dec10` 推送自动关闭，无需另行授权）；D4（domutils 根因已修，当前 Dependabot Updates 因 `minimatch` #11 medium 失败待后续评估）；D5（发布 checklist 预演待授权，发布/镜像推送未执行）；A6 管理端全文诊断/手动重试按需另立；A3/A4/A5 已知边界（单进程内存队列重启丢任务/多实例不共享、read-modify-write 并发编辑竞态、A3 finish 前合并 target 极小竞态、极端 DB 故障 failed 写回仅 warn、状态/来源裸 string、MySQL float 单精度、超时后队列延迟完成不重复触发）；真实生产旧库迁移/真实 Auth0/OIDC 凭据/首次发布/`AGENTS.md` 同步仍待用户授权。

## 新定位承接 · 阶段 4：页面抓取阶段 A + 仓库卫生 D（2026-12-26 正式立项，组合 1）

> **用户裁定记录（2026-12-26，决策卡 `dec_4bb70b61`）**：选择「组合 1：页面抓取阶段 A + 仓库卫生 D（推荐）」。本阶段仅包含页面抓取/全文抓取阶段 A（静态增强，A1–A6）与仓库卫生 D（D1–D5），不引入浏览器 sidecar/Redis，不纳入阶段 4 AI 友好、账号/多实例专项，不自动发布、不触发 `workflow_dispatch`、不打 tag、不 push；`AGENTS.md` 仍未授权修改。规划依据：[下一阶段规划评估（2026-12-26）](./drafts/2026-12-26-next-stage-planning-evaluation.md) 与 [页面抓取与全文抓取分层架构候选（2026-12-25）](./drafts/2026-12-25-page-fetching-fulltext-architecture.md)。

- [x] **A1 纯函数 extractor** (Priority: High) — **已完成（2026-12-26）**
  - 范围：`extract(html, url)` 纯函数（Readability 风格启发式，无网络、无全局状态）；保留 `extractFullText` 兼容；输出标题/正文/作者/时间/摘要；XSS 过滤延续 `sanitizeHtml`。
  - 验收：单测覆盖正文/元数据/编码/噪音/多容器评分/空壳页；断言 extract 不调用出站网络；既有 `fulltext.test.ts` 与 feed-fetch 全文用例回归通过。
  - 进度与证据：已完成（2026-12-26，提交 `7c9e112`）；`lib/rss/fulltext.ts` 新增纯函数 `extract`（Readability 风格启发式、语义 `article`/`main` 优先、侧栏/评论/负向签名清理且保护布局包裹与 `pre/code`、相对链接解析、`MAX_EXTRACT_HTML_LENGTH=2MiB` 上限、`sanitizeHtml` XSS 过滤），保留 `extractFullText`/`getFullText` 兼容。
- [x] **A2 质量评分与策略** (Priority: High) — **已完成（2026-12-26）**
  - 范围：`lib/rss/extract-quality.ts` 纯函数质量评分（正文长度/段落/链接密度/空壳页/登录墙/验证码/错误页特征）；`fetchFullTextForArticle` 仅在质量达标时覆盖 RSS 原文，否则保留原文并记录告警日志。
  - 验收：表驱动单测覆盖阈值边界与典型空壳/错误页；集成测试断言低质量页面保留 RSS 原文、既有全文抓取用例通过。
  - 进度与证据：已完成（2026-12-26，提交 `7c9e112`）；`assessContentQuality` 评分 0–100 + `accepted`/`features`/`reasons`，短墙特征仅在弱结构页面判罚（正常长文提及验证码/404/请先登录仍通过）；`feed-fetch` 低质量时保留 RSS 原文并输出脱敏告警；测试 `lib/rss/fulltext.test.ts`、`lib/rss/extract-quality.test.ts`、`server/services/feed-fetch.service.test.ts` 共 34 用例通过；`lint`（0 error/8 既有 warning）、`typecheck`、`check`、`build`、`lint:md`、`docs:build`、`git diff --check` 通过；全量 `pnpm run test` 最终复跑 76 passed | 1 skipped（77 文件）/ 543 passed | 7 skipped（550 用例）（此前一次因 `rss-api.test.ts` 并发环境瞬态 500 失败，单独与最终全量均通过）。
  - Review Gate：文档/阶段登记与 A1/A2 代码分别独立审查，均经多轮修复后 Pass（含 security-guardian Pass；记录见 `artifacts/review-gate/2026-12-26-phase4-stageA-D-registration.md`、`artifacts/review-gate/2026-12-26-phase4-3a-a1-a2.md`）。
- [x] **A3 异步队列与限流** (Priority: Medium) — **已完成（2026-12-30）**
  - 范围：RSS 入库不再同步等待全文；共享队列 + 按域名并发/间隔、URL 去重、`429`/`Retry-After` 退避、失败上限；不引入 Redis（单进程队列，文档说明）。
  - 验收：慢全文不阻塞 `fetchFeed` 返回；同域名并发不超限；重复 link 只入队一次；429 按 `Retry-After` 退避。
  - 进度与证据：已完成（2026-12-30，提交 `f37cc26`）；新增 `server/services/fulltext-queue.service.ts`（单进程内存队列：全局/域名并发与最小间隔、同链接合并订阅者只抓一次并写回全部目标文章、`FULLTEXT_MAX_PENDING` 容量上限、429 按 Retry-After、5xx/超时指数退避、404 等不重试、最大尝试次数、脱敏日志）；`lib/rss/fetcher.ts` 新增 `FetchHttpError`/`parseRetryAfterMs`（保持原错误消息）；`feed-fetch.service.ts` 入库后异步入队不等待，Hook 派发顺序保持；`.env.example`/`docs/usage.md §3.7` 已补配置与单进程限制说明。
  - 验证与 Review：`pnpm install --frozen-lockfile`、`lint`（0 error/8 既有 warning）、`typecheck`、`check`、`build`、`lint:md`、`docs:build`、`git diff --check` 通过；定向 vitest 3 文件 40 passed（队列/集成/fetcher）；全量 `pnpm run test` 79 passed | 1 skipped（80 文件）/ 566 passed | 7 skipped（573 用例）；独立 Review Gate + security-guardian Round 1 Pass → 修复同链接跨用户合并/队列上限/同步抛错/日志/时间边界后 Round 2 Pass（记录 `artifacts/review-gate/2026-12-30-phase4-a3-fulltext-queue.md`）；未 push/未发布。
  - 残余/已知边界：A3 后正常 Hook 收到 RSS 原文（含全文 Hook 的等待/超时回退由 A5 处理）；异步写回为 read-modify-write，若用户并发编辑文章字段可能被覆盖（登记待 A5/A6 评估）；队列为单进程内存队列，重启丢未完成任务、多实例不共享（不引入 Redis）。
- [x] **A4 数据字段与迁移** (Priority: Medium) — **已完成（2026-12-30）**
  - 范围：Article 增加 `fullTextStatus`/`fullTextSource`/`fullTextScore`（最终命名实施前确认）与 SQLite/PG/MySQL 迁移/回滚；旧数据默认状态兼容。
  - 验收：三引擎迁移 SQL 分支/幂等/回滚测试；API/序列化兼容。
  - 进度与证据：已完成（2026-12-30，提交 `aa39e64` 实体/迁移/API/序列化 + `c85012d` 队列状态写回与真实引擎校验）；Article 新增 `full_text_status`（varchar(32) NOT NULL DEFAULT 'skipped'）、`full_text_source`（varchar(32) nullable）、`full_text_score`（float nullable），新增迁移 `1800000000000-AddArticleFullTextFields` 并加入 `bundledMigrations`；SQLite 实测旧数据默认 `skipped`、迁移幂等、undo 删列、重跑恢复并保留旧行默认；PG/MySQL mock SQL 断言 + 真实容器（postgres:16-alpine / mysql:8.4）`MIGRATION_ENGINE_SMOKE=1` 7 passed（日志 `artifacts/review-gate/2026-12-30-phase4-a4-engine-smoke.log`）；文章列表 select 与 `serializeArticleForHook` additive 暴露字段（列表仍不含 content）；队列成功 `fetched/static/score`、质量不足/正文短/空内容 `fallback/rss/score`、最终失败 `failed/rss`；仅前 50 篇有效链接置 pending，无效链接/队列满/超限 skipped；写回异常进入重试不再吞错。
  - 验证与 Review：`lint`（0 error/8 既有 warning）、`typecheck`、`check`、`build`、`lint:md`、`docs:build`、`git diff --check` 通过；定向迁移/队列/feed-fetch/hook/hardening 56 passed；全量 `pnpm run test` 80 passed | 1 skipped（81 文件）/ 570 passed | 7 skipped（577 用例）；独立 Review Gate + security-guardian Round 1 Reject（pending 滞留/吞写回异常/真实引擎用例未适配/全量证据/提交规模）→ 修复后 Round 2 B1–B3 关闭、B4 全量通过 → Pass（记录 `artifacts/review-gate/2026-12-30-phase4-a4-fulltext-fields.md`）；未 push/未发布。
  - 残余/已知边界：空内容/短正文/merged 多目标状态同步/重试期间保持 pending 到最终 failed 的端到端测试未单列（队列/迁移/集成已有覆盖，后续补强）；DB 极端故障下最终 failed 写回失败仅 warn、rejected 回写失败会使 fetchFeed 走失败链路；状态/来源仍为 string（未收紧为联合类型）；MySQL float 单精度；A3 已知 finish 前合并 target 极小竞态保留登记；无 UI 变更，V 阶段跳过。
- [x] **A5 Hook 等待/回退** (Priority: Medium) — **已完成（2026-12-30）**
  - 范围：依赖全文 Hook 等待完成后触发；超时回退 RSS 原文并标注来源；不依赖全文 Hook 保持即时。
  - 验收：Hook 完成/超时路径测试；原有 Hook 回归通过。
  - 进度与证据：已完成（2026-12-30，提交 `0ffc13b`）；全文队列新增 `waitForArticles`（基于活跃任务目标判断 pending，成功/最终失败后通知，超时 timed-out，timer/waiter 清理）；Hook 依赖分类 `notification`/`webhook`/`regular`/`aiSummary` 等待、`download`/`bitTorrent` 即时；等待上限 `FULLTEXT_HOOK_WAIT_TIMEOUT_MS`（默认 15000ms、封顶 2^31-1）；完成后重载文章再过滤触发，超时/仍 pending 时条件更新 `fallback/rss/null` 并回退 RSS 原文，每 Hook 仅触发一次（队列延迟完成写回 fetched 不二次触发）；`feed-fetch` 注入队列与超时配置；新增完成/超时/混合 Hook/非依赖不等待/配置解析测试。
  - 验证与 Review：`lint`（0 error/8 既有 warning）、`typecheck`、`check`、`build`、`lint:md`、`docs:build`、`git diff --check` 通过；定向 4 文件 36 passed（队列/hook 等待/hook-engine/feed-fetch.hook），后续补测定向 2 文件 17 passed；全量 `pnpm run test` 81 passed | 1 skipped（82 文件）/ 576 passed | 7 skipped（583 用例）；独立 Review Gate + security-guardian deep Round 1 Pass → 修复超时竞态（重载 DB 权威状态避免覆盖 fetched）/超时上限 clamp/混合 Hook 与延迟完成不重复触发测试后 Round 2 Pass（记录 `artifacts/review-gate/2026-12-30-phase4-a5-fulltext-hook-wait.md`）；未 push/未发布。
  - 残余/已知边界：超时后队列仍可能继续完成并把文章更新为 fetched（Hook 已按 fallback RSS 触发一次，不再重复触发）；重载/条件更新失败时使用本地 fallback 兜底并保留日志；A3 finish 前合并 target 极小竞态沿用登记。
- [x] **A6 文档与配置** (Priority: Low) — **已完成（2026-12-30，文档/配置侧；管理端诊断按需另立）**
  - 范围：`.env.example`/`docs/usage.md` 配置与限制说明（单实例/进程内队列、robots/ToS 合规）；管理端全文诊断按需另立。
  - 验收：`lint:md`/`docs:build` 通过；文档常量与代码一致。
  - 进度与证据：已完成文档/配置侧（提交随 A5 文档收口）；`.env.example` 补 `FULLTEXT_HOOK_WAIT_TIMEOUT_MS=15000`；`docs/usage.md §3.7` 补 Hook 等待/回退语义、合规/ToS 边界（遵守 robots/ToS、不绕过登录墙/付费墙/验证码、质量拒绝回退）、单进程队列/重启丢任务/多实例不共享/极端 DB 失败限制；管理端全文状态诊断/手动重试未实现，按需另立候选（不在本阶段）。
- [x] **D1 告警与依赖** (Priority: Medium) — **已完成（2026-12-30；远端 domutils #3/#4/#7 推送后复扫已关闭）**
  - 修复：GHSA-42h4-gpjh-8xhf / CVE-2026-145165（domutils development 1.3.0–4.0.2 → 4.1.0）及同链 2 条 medium domutils 告警。上游 `stylelint-config-cmyr@1.1.1` 仍经 `postcss-html@2→htmlparser2@9→domutils@^3`（3.x 无修复）且要求 stylelint 18，无法直接升级消除；按用户 2026-12-30 授权在 `pnpm-workspace.yaml` 定向 override `'htmlparser2@8>domutils': '4.1.2'`（仅命中 dev 链 `stylelint-config-cmyr@1.0.0→postcss-html@1.8.1→htmlparser2@8.0.2→domutils`，`pnpm why domutils --prod` 为空），注释注明上游支持后移除。
  - 兼容与证据：`pnpm install --frozen-lockfile`、`lint`（0 error/8 既有 warning）、`lint:css`、`typecheck`、`check`、`build`、`lint:md`、`git diff --check` 通过；stylelint 实测 Vue（postcss-html 解析 style 标签）合法文件 exit 0、含规则违规 exit 2；`pnpm audit --registry=https://registry.npmjs.org --audit-level=high` exit 0（domutils 告警消失；余 1 moderate minimatch、1 low tar 与本告警无关）；全量 `pnpm run test` 78 passed | 1 skipped（79 文件）/ 553 passed | 7 skipped（560 用例）；独立 Review Gate 记录 `artifacts/review-gate/2026-12-30-domutils-override.md`；未 push/未发布。
- [ ] **D2 PR 同步** (Priority: Medium) — **跳过（需远端/用户授权，保持待裁定）**
  - 现状：6 个 open Dependabot PR（#3/#8/#13/#16/#21/#30）同步/合并属远端写操作，本阶段未执行、未合并、未改写分支；保留待用户明确授权后处理。（Issue #31 已由 `github-actions[bot]` 于 2026-12-26 随 `c9dec10` 推送自动关闭，不属于 D2 待授权项。）
- [x] **D3 机器人噪音** (Priority: Low) — **已完成（2026-12-26 文档侧 + Issue #31 自动关闭）**
  - 范围：调整 `docs/usage.md` 发布 checklist 中会触发待办转 Issue 工作流的字面量，避免后续 push 再次生成假 Issue；Issue #31 由工作流/机器人随推送自动关闭。
  - 验收：`docs/usage.md` 检查项不再包含触发词；Issue #31 已关闭。
  - 进度与证据：文档侧已完成（2026-12-26，提交 `ad3727b`）；`docs/usage.md` 发布 checklist 改为“待办转 Issue 工作流”；Issue #31 已由 `github-actions[bot]` 于 2026-12-26T13:37:58Z 随 `c9dec10` 推送自动关闭（`state=CLOSED/COMPLETED`），无需另行授权。
- [ ] **D4 Dependabot Updates 失败** (Priority: Low) — **domutils 根因已修；当前因 minimatch #11 medium 失败（待后续评估）**
  - 现状：原 `domutils` `security_update_not_possible` 已通过定向 override 修复，推送 `10003ac` 后 domutils 告警已关闭；随后 Dependabot Updates 在 `f58082f` 与 `10003ac` 推送后仍因 `minimatch` 11.0.20 → 11.0.25（medium，#11 runtime）报 `security_update_not_possible` 失败，属独立残余，需后续评估升级/豁免（本阶段不越权修改）。
- [ ] **D5 发布 checklist 预演** (Priority: Low) — **本轮未执行（留待独立任务）**
  - 现状：本轮按用户要求不触发发布、不 `workflow_dispatch`、不 push；本地只读预演未纳入本轮范围，3D 已交付 checklist 保留，发布相关预演与授权留待后续独立任务。

### 发布与迁移准备（2026-12-29 用户裁定：暂缓首次发布，先准备迁移与凭据）

> 用户 2026-12-29 裁定：**暂缓首次发布；先准备迁移与凭据**（不执行生产迁移、不进行真实 Auth0/OIDC 联调、不发布）。本轮仅本地提交，不 push/不发布/不触发 release；真实生产迁移、真实凭据与发布授权仍待用户另行确认。

- [x] **旧库迁移准备（文档 + 离线报告校验）** — **已完成（2026-12-29）**
  - 新增 [生产旧库迁移 Runbook](../guide/migration-runbook.md)（前置检查、备份/回滚、dry-run 与演练、幂等/校验、验收清单、证据留存；仅本地/测试库演练）。
  - 新增 `scripts/migrate/verify-report.mjs`（`pnpm run migrate:verify-report -- --report <file> --expect dry-run|apply [--require-backup]`）与单测，校验报告 `ok/errors`、必需表、账目 `read=inserted+skippedExisting+skippedInvalid`、warnings 与备份标记；不读取数据库/网络、不打印报告敏感内容。
  - 演练证据：`pnpm exec vitest run scripts/migrate/runner.test.mjs scripts/migrate/verify-report.test.mjs` 通过（本地临时 SQLite 库/fixture）；未连接生产、未读取真实数据。
- [x] **凭据准备（Auth0/OIDC 与旧 accessToken）** — **已完成文档/占位（2026-12-29）**
  - 新增 [凭据准备 Runbook](../guide/credentials-runbook.md)：Auth0/OIDC 与迁移临时凭据清单（占位）、环境变量/存储位置/最小权限、配置与联调前置、预检方式、轮换/回滚/禁用步骤、旧 accessToken 默认不迁移及待裁定边界。
  - `.env.example` 增加迁移临时凭据注释占位（无真实值）；未创建真实凭据、未读取/打印真实 secret、未进行真实 OIDC 联调。
- [x] **索引与发布口径同步** — `docs/README.md`、`docs/usage.md` 增加 runbook 链接；`docs/plan/backlog.md` 与 `docs/plan/roadmap.md` 记录“首次发布暂缓、先准备迁移与凭据”状态。
- [ ] **仍待用户授权/人工**：真实生产旧库迁移执行（备份副本与窗口）、真实 Auth0/OIDC 租户凭据与联调窗口、旧 `accessToken`/API Token 是否另立新模型、首次发布/镜像推送授权、`AGENTS.md` 同步授权。

### 阶段 4 期间维护记录

### 归档后维护记录

- [x] **依赖升级：caomei-ui 1.9.1 → 1.9.2（2027-01-02）**
  - 上游 caomei-ui 1.9.2（tag v1.9.2=454a0980、npm latest=1.9.2、downstream-compat 6/6 success）：无公共 props/events/slots/CSS 变量/类名变更、无 BREAKING；FormItem 标签点击跳过 `aria-hidden`/`hidden`/`inert` 隐藏控件聚焦可见控件；SelectButton 窄屏折行；Slider 极窄容器轨道最小宽 `min(120px,100%)`；运行时传递依赖 reka-ui 2.13.1、@tanstack/vue-table 9.3.8、@lucide/vue 1.96.0（本仓直接依赖 `@lucide/vue ^1.96.0` 已满足）。
  - 变更：`package.json` 精确锁定 `caomei-ui` `1.9.2`；`pnpm-lock.yaml` 仅更新 caomei-ui 1.9.2 及传递依赖 reka-ui 2.13.1、@tanstack/vue-table/table-core 9.3.8（无 1.9.1 残留、无无关升级）；`pnpm-workspace.yaml` `minimumReleaseAgeExclude` 同步为 `caomei-ui@1.9.2`；提交 `e7729b9`。
  - 适配评估：本仓无 SelectButton/Slider 使用；`--caomei-select-max-width` 契约未变，4 文件 12 处业务性宽度覆盖保留，注释同步为“caomei-ui 1.9.1/1.9.2 未变更 --caomei-select-max-width 契约”；`tests/unit/ui/caomei-ui-upgrade.test.ts` 更新为 1.9.2 精确版本/无旧版残留/传递版本断言与 12 处覆盖计数。
  - 验证：`pnpm install --frozen-lockfile`、`lint`（0 error/8 既有 warning）、`lint:css`、`typecheck`、`check`、`build`、`lint:md`、`docs:build`、`git diff --check` 通过；定向契约测试 2 passed；全量 `pnpm run test` 81 passed | 1 skipped（82 文件）/ 576 passed | 7 skipped（583 用例）；E2E `E2E_SKIP_BUILD=1 pnpm run test:e2e` 111 passed（3 视口，含 a11y/视觉截图）；UI 记录 `artifacts/ui-validation/2027-01-02-caomei-ui-1.9.2-ui-validation.md`；Review Gate 记录 `artifacts/review-gate/2027-01-02-caomei-ui-1.9.2.md`；未改 `AGENTS.md`。
  - 残余：上游 SelectButton/Slider 窄屏修复本仓未使用未单独验证；`.nuxt/test` 旧构建缓存残留不影响提交。

- [x] **依赖升级：caomei-ui 1.9.0 → 1.9.1（2026-12-26）**
  - `package.json` 精确锁定 `1.9.1`、`pnpm-lock.yaml` 仅更新 caomei-ui 及其内置 `@tanstack/vue-table`/`table-core`、`pnpm-workspace.yaml` 的 `minimumReleaseAgeExclude` 同步为 `caomei-ui@1.9.1`；未升级无关依赖（Node engines `^22.23.4 || ^24.22.1 || >=26.12.1` 满足 1.9.1 `^22.13.0 || >=24`）。
  - 1.9.1 无公共 props/events/slots/CSS 变量/类名变更，无 BREAKING；DataTable 非受控分页回写修复、Button reduced-motion 加载指示、文档与工具链更新不影响本仓现有受控分页用法。
  - `components/custom-queries/custom-query-form-drawer.vue`、`components/feeds/feed-form-drawer.vue`、`components/hooks/hook-form-drawer.vue`、`pages/admin/users.vue` 共 12 处 `--caomei-select-max-width: none` 经评估为业务性列宽覆盖而非上游缺陷 workaround，保留并注明依据；无遗留上游 workaround 需移除。
  - 验证：新增 `tests/unit/ui/caomei-ui-upgrade.test.ts`、`pnpm run test:e2e` 111 passed（3 视口，含 a11y/视觉截图）；UI 验证记录见 `artifacts/ui-validation/2026-12-26-caomei-ui-1.9.1-ui-validation.md`；独立 Review Gate 记录见 `artifacts/review-gate/2026-12-26-caomei-ui-1.9.1.md`；未改 `AGENTS.md`/未 push/未发布/未触发 release。
