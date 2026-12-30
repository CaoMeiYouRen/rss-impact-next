# RSS Impact Next 当前待办

> 说明：本文件仅保留当前迭代（下一阶段）任务。已完成阶段请迁移到 `todo-archive.md`。
> 本阶段对应 [迁移方案](./migration.md) 的 Phase 2 功能矩阵条目。

> **阶段 2 已完成（2026-12-22）**：用户确认阶段 2 实施规划及 §8 全部待确认项（按推荐执行），2A–2F 已全部完成并独立 Review Gate Pass；完成记录、验证边界与残余见下方阶段 2 章节。规划依据：[阶段 2 实施规划（2026-12-21）](./drafts/2026-12-21-phase2-hook-custom-query-implementation-plan.md)。
>
> **阶段 3 已正式立项（2026-12-24 用户授权推进）**：按 [阶段 3 实施规划（草案）](./drafts/2026-12-24-phase3-admin-migration-delivery-implementation-plan.md) 推荐方案 B 执行：`3S-A → 3S-B → 3A → 3B → 3C → 3D`；3S-A、3S-B、3A、3B、3C、3D 全部已完成（Review Gate 复审收口；不自动发布）。用户仅采用不改变安全/权限/外部承诺的推荐默认（每用户订阅上限默认 500 可配置、限流保持单实例仅文档化不引 Redis、不授权自动发布、残余收敛前置）；旧库 ID 策略按 §7 推荐默认 A 实现（保留旧数值 ID 为字符串主键，真实生产旧库迁移仍需人工确认并在备份副本上执行）、旧 accessToken 按推荐默认不迁移（如需迁移待用户另行确认）、MySQL/PG 跨引擎迁移按推荐默认在 3C 本地容器实测；未明确的真实生产数据迁移、真实 OIDC 凭据与发布授权保持待人工确认。`AGENTS.md` 当前阶段同步仍列为待授权项（未修改）。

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
- [x] **A6 文档与配置** (Priority: Low) — **已完成（2026-12-30，文档/配置侧）**
  - 范围：`.env.example`/`docs/usage.md` 配置与限制说明（单实例/进程内队列、robots/ToS 合规）；管理端全文诊断按需另立。
  - 验收：`lint:md`/`docs:build` 通过；文档常量与代码一致。
  - 进度与证据：已完成文档/配置侧（提交随 A5 文档收口）；`.env.example` 补 `FULLTEXT_HOOK_WAIT_TIMEOUT_MS=15000`；`docs/usage.md §3.7` 补 Hook 等待/回退语义、合规/ToS 边界（遵守 robots/ToS、不绕过登录墙/付费墙/验证码、质量拒绝回退）、单进程队列/重启丢任务/多实例不共享/极端 DB 失败限制；管理端全文状态诊断/手动重试未实现，按需另立候选（不在本阶段）。
- [x] **D1 告警与依赖** (Priority: Medium) — **本地完成（2026-12-30；远端告警待 push 后复扫关闭）**
  - 修复：GHSA-42h4-gpjh-8xhf / CVE-2026-145165（domutils development 1.3.0–4.0.2 → 4.1.0）及同链 2 条 medium domutils 告警。上游 `stylelint-config-cmyr@1.1.1` 仍经 `postcss-html@2→htmlparser2@9→domutils@^3`（3.x 无修复）且要求 stylelint 18，无法直接升级消除；按用户 2026-12-30 授权在 `pnpm-workspace.yaml` 定向 override `'htmlparser2@8>domutils': '4.1.2'`（仅命中 dev 链 `stylelint-config-cmyr@1.0.0→postcss-html@1.8.1→htmlparser2@8.0.2→domutils`，`pnpm why domutils --prod` 为空），注释注明上游支持后移除。
  - 兼容与证据：`pnpm install --frozen-lockfile`、`lint`（0 error/8 既有 warning）、`lint:css`、`typecheck`、`check`、`build`、`lint:md`、`git diff --check` 通过；stylelint 实测 Vue（postcss-html 解析 style 标签）合法文件 exit 0、含规则违规 exit 2；`pnpm audit --registry=https://registry.npmjs.org --audit-level=high` exit 0（domutils 告警消失；余 1 moderate minimatch、1 low tar 与本告警无关）；全量 `pnpm run test` 78 passed | 1 skipped（79 文件）/ 553 passed | 7 skipped（560 用例）；独立 Review Gate 记录 `artifacts/review-gate/2026-12-30-domutils-override.md`；未 push/未发布。
- [ ] **D2 PR 同步** (Priority: Medium) — **跳过（需远端/用户授权）**
  - 现状：6 个 open Dependabot PR（#3 mergeable 但 Test 失败；#8/#13/#16/#21/#30 冲突）。本轮不 push/不合并远端 PR、不改写分支，保留待用户授权后处理。
- [x] **D3 机器人噪音** (Priority: Low) — **部分完成（2026-12-26）**
  - 范围：调整 `docs/usage.md` 发布 checklist 中会触发待办转 Issue 工作流的字面量，避免后续 push 再次生成假 Issue；Issue #31 关闭属远端写操作需用户授权，本轮不关闭并登记跳过。
  - 验收：`docs/usage.md` 检查项不再包含触发词；Issue #31 关闭待授权。
  - 进度与证据：已完成文档侧（2026-12-26，提交 `ad3727b`）；`docs/usage.md` 发布 checklist 改为“待办转 Issue 工作流”，不再含会触发机器人的字面量；未关闭 Issue #31（远端写操作待用户授权）。
- [ ] **D4 Dependabot Updates 失败** (Priority: Low) — **本地缓解完成（待 push 后 Dependabot 复扫确认）**
  - 现状：失败日志为 `security_update_not_possible`（`domutils` 3.2.2 → 4.1.0 跨 major），与 D1 同根因；本轮已通过定向 override 消除本地 domutils 告警链，待用户授权 push 后由 Dependabot 复扫确认关闭（未 push 前远端告警仍显示 open）。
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

- [x] **依赖升级：caomei-ui 1.9.0 → 1.9.1（2026-12-26）**
  - `package.json` 精确锁定 `1.9.1`、`pnpm-lock.yaml` 仅更新 caomei-ui 及其内置 `@tanstack/vue-table`/`table-core`、`pnpm-workspace.yaml` 的 `minimumReleaseAgeExclude` 同步为 `caomei-ui@1.9.1`；未升级无关依赖（Node engines `^22.23.4 || ^24.22.1 || >=26.12.1` 满足 1.9.1 `^22.13.0 || >=24`）。
  - 1.9.1 无公共 props/events/slots/CSS 变量/类名变更，无 BREAKING；DataTable 非受控分页回写修复、Button reduced-motion 加载指示、文档与工具链更新不影响本仓现有受控分页用法。
  - `components/custom-queries/custom-query-form-drawer.vue`、`components/feeds/feed-form-drawer.vue`、`components/hooks/hook-form-drawer.vue`、`pages/admin/users.vue` 共 12 处 `--caomei-select-max-width: none` 经评估为业务性列宽覆盖而非上游缺陷 workaround，保留并注明依据；无遗留上游 workaround 需移除。
  - 验证：新增 `tests/unit/ui/caomei-ui-upgrade.test.ts`、`pnpm run test:e2e` 111 passed（3 视口，含 a11y/视觉截图）；UI 验证记录见 `artifacts/ui-validation/2026-12-26-caomei-ui-1.9.1-ui-validation.md`；独立 Review Gate 记录见 `artifacts/review-gate/2026-12-26-caomei-ui-1.9.1.md`；未改 `AGENTS.md`/未 push/未发布/未触发 release。

## 新定位承接 · 阶段 3（2026-12-24 正式立项并实施）

> **本轮授权裁定记录（2026-12-24）**：用户授权按草案方案 B 推进并开始 3S-A；仅采用草案中不改变安全/权限/外部承诺的推荐默认（如每用户订阅上限推荐默认 500 可配置、单实例限流仅文档化且不引入 Redis、3S 残余收敛前置、不授权发布/发包）；§7 中旧库 ID 策略按推荐默认 A 在 3C 实现（真实生产迁移待人工确认）、MySQL/跨引擎迁移在 3C 本地容器实测；admin 边界/OIDC 按推荐默认 A 在 3A/3B 实施；其余未明确裁定的项保持待裁定；不修改 `AGENTS.md`。

- [x] **3S-A 阶段 2 后端残余与安全加固** (Priority: High) — **已完成（2026-12-24）**
  - 范围：`/api/feeds/import` 认证/守卫前不读取/缓冲大 body 与流中断测试；限流未知 `/api/auth/*` 桶收敛 + `TRUSTED_PROXIES` 部署文档示例（不引 Redis）；OPML 导入事务化 + 每用户订阅上限（默认 500 可配置，推荐默认为初始值）+ 回滚测试；AI 重试/超时/部分写库、分类分段、regular 批量单篇隔离、HookLog 关联文章二次 userId 过滤；下载 `.part` 并发互斥、autoRemove 状态同步/qBittorrent 实例校验、`Fails.`/会话过期、引用保护/跨用户路径、已存在文件 maxFileSize、未知大小轮询耗尽；CustomQuery 公开路由 key 校验顺序/不可区分错误与 XML 控制字符清洗。
  - 验收：对应残余均有回归测试（成功/失败/回滚/边界/安全）；`pnpm install --frozen-lockfile`（如需）、`check`/`lint`/`typecheck`/`test`/`build` 通过；独立 Review Gate Pass + 安全评估；未完成子项如实登记剩余。
  - 进度：已完成（2026-12-24）；配额统一接入直接创建与 OPML 导入（`feed-quota.service.ts`，默认 500/0 不限/同进程按用户串行），OPML 写入异常整体回滚；限流精确认证路径白名单；AI 分类分段全成功才写回且等待默认退避预算约 140s；regular 单篇保存隔离与回退；HookLog 关联文章二次 userId 过滤；下载唯一 `.part`/单飞选项键/已有文件大小复核/跨用户 skip 不复用路径；资源引用保护仅成功资源；qBittorrent `Fails.`/403 重登/autoRemove 实例与跨用户同 hash 保护/未知体积耗尽记 fail；CustomQuery key 先校验且未绑定与错误 key 文案一致、XML 控制字符清洗。
  - 验收证据：提交 `95eacef`（立项登记）、`6322c6c`（导入缓冲/事务/配额初版）、`2d9da64`（限流桶）、`b5bc3b2`（AI/regular/HookLog）、`7825bfd`（下载/BT/资源）、`bed38fc`（CustomQuery）、`0d2a0e8`/`ae17cc8`/`5bb1e89`（Review Gate 修复）；独立 Review Gate 首轮 Reject → Round 2 Pass（含 security-guardian 评估），记录 `artifacts/review-gate/2026-12-24-phase3-3s-a.md`；验证：`pnpm run check`、`lint`（0 error / 8 warning 既有）、`typecheck`、`test`（60 文件 / 448 用例）、`build`、`lint:md`、`docs:build`、`git diff --check` 通过；未连接真实 PostgreSQL/MySQL（归 3C），无 UI 变更 V 跳过。
- [x] **3S-B 错误码本地化、前端/E2E 与文档收敛** (Priority: High) — **已完成（2026-12-24）**
  - 范围：稳定错误码与 `Accept-Language` 本地化基线；2F 前端残余与 E2E 补强；`migration.md` 同步与 `AGENTS.md`（待授权）。
  - 验收：错误码/本地化测试、E2E/a11y/视觉验证、文档检查与 Review Gate Pass。
  - 进度：已完成（2026-12-24）；注册并本地化 `/api/*` 统一错误处理（zh-CN 默认/en-US，覆盖 400/401/403/404/409/413/429/500 与校验错误，不泄露堆栈/密钥）；2F 四页面错误态与空态互斥、`/hook-logs` Hook/订阅源筛选、Hook 表单编辑态留空/掩码保留密钥与校验修复（服务端 schema 允许合并前留空）、补表单校验/未登录跳转/错误态/日志终态等待/改密成功 E2E；`migration.md`/`usage.md` 同步（`AGENTS.md` 仍未授权修改）。
  - 验收证据：独立 Review Gate Pass（见 `artifacts/review-gate/2026-12-24-phase3-3sb.md`）；`pnpm run check`/`lint`/`typecheck`/`test`/`build`/`lint:md`/`docs:build` 通过；`pnpm run test:e2e` 84 passed（3 视口，含 a11y/视觉）；UI 记录 `artifacts/ui-validation/2026-12-24-3sb-ui-validation.md` 与 `artifacts/ui-validation/2026-12-24-3sb/`。
- [x] **3A admin-only 管理端与日统计** (Priority: High) — **已完成（2026-12-24）**
  - 范围：`/admin/*` 用户/系统/日统计页面与 `/api/admin/*`（`requireAdmin`）、DailyCount 统计任务/重算、侧栏真实入口、i18n/a11y/E2E。
  - 验收：普通用户拒绝（路由/API/导航）；管理员操作与危险确认/日志；日统计幂等与跨引擎边界；Review Gate Pass。
  - 进度：已完成（2026-12-24）；新增 `middleware/admin.ts` 与 `/admin/users`、`/admin/system`、`/admin/daily-count` 页面（侧栏 admin 链接、双语词条、移动卡片、暗色）；新增 `/api/admin/users`（列表脱敏/搜索/角色过滤、创建 Better-Auth 兼容哈希密码、更新名称/角色/重置密码吊销会话、删除清理 Session/Account 且禁止自删/删除或降级最后一个管理员）、`/api/admin/system`（脱敏运行时/数据库信息、SQLite VACUUM 仅 SQLite、空订阅清理仅禁用不删除）、`/api/admin/daily-count`（按日聚合/幂等取最大值/全 0 跳过、最近 N 天含今天重算、日期范围分页查询）；新增 `DailyCountService` 与每日 01:00 `daily-count` 任务；修复 SQLite 下 Better-Auth ISO 与 TypeORM 时间字符串混合导致的排序/统计边界（用户列表排序、用户计数按 UTC 归一化）；管理端敏感写操作（用户创建/更新/删除、VACUUM、空订阅清理）写入结构化审计日志（`[admin-audit]`：actorId/targetId/action/脱敏摘要，不记录密码与邮箱原文）；用户写入与日统计 upsert 增加进程内串行锁。
  - 验证边界：真实 PostgreSQL/MySQL 未连接（VACUUM 仅 SQLite 已断言 400，系统信息其余引擎为 best-effort 查询；真实跨引擎验证归 3C）；删除用户仅清理认证数据，业务数据按旧版语义保留并在确认文案说明；空订阅清理按订阅所属用户判断关联（旧版语义，跨用户引用不保护）；并发保护为单实例进程内锁，多实例需共享锁/数据库唯一约束（`daily_count.date` 唯一约束与跨实例原子 upsert 未引入，登记残余）。
  - 验收证据：独立 Review Gate Pass（见 `artifacts/review-gate/2026-12-24-phase3-3a.md`）；`pnpm run check`/`lint`/`typecheck`/`test`/`build`/`lint:md`/`docs:build` 通过；`pnpm run test:e2e`（含新增 admin.spec、admin-visual、a11y 管理端）通过；UI 记录 `artifacts/ui-validation/2026-12-24-3a-ui-validation.md` 与 `artifacts/ui-validation/2026-12-24-3a/`。
- [x] **3B 认证/账号补齐** (Priority: High) — **已完成（2026-12-24）**
  - 范围：可选 OIDC/Auth0（Better-Auth 能力 spike + mock 测试）、个人资料编辑；演示模式/邮箱验证/密码重置/旧 accessToken 按待裁定项处理。
  - 验收：配置开关显隐、绑定/冲突规则、密钥脱敏、回归测试与 Review Gate Pass。
  - 进度：已完成（2026-12-24）；按 §7 推荐 A 采用 Better-Auth 1.7.31 内置 `genericOAuth`（OIDC discovery，Auth0 通过 issuer 派生）：`OIDC_ISSUER`/`OIDC_DISCOVERY_URL`、`OIDC_CLIENT_ID`、`OIDC_CLIENT_SECRET`、可选 `OIDC_PROVIDER_ID`/`OIDC_DISPLAY_NAME`/`OIDC_SCOPES`；未配置/不完整保持仅邮箱密码登录；生产环境非本机明文端点拒绝；`DISABLE_REGISTRATION=true` 同时禁止 OIDC 新用户自动注册；显式 `accountLinking.disableImplicitLinking: true` 禁止按邮箱自动合并，同邮箱未绑定返回 `account_not_linked` 并重定向登录页本地化提示；登录/注册页按 `/api/auth-providers` 公开列表显隐第三方按钮（不泄露密钥）；个人资料页支持修改显示名称（`PUT /api/profile` Zod 校验，仅接受 name，忽略提权字段）；未实现演示模式/邮箱验证/密码重置/旧 accessToken（§7 推荐 A：待 SMTP 通道与单独裁定）。
  - 验证边界：OIDC 全流程以本地 mock provider（discovery/authorize/token/userinfo）集成测试验证（含回调路径 `/api/auth/callback/{providerId}`、篡改 state 拒绝、`DISABLE_REGISTRATION=true` 禁止 OIDC 新用户注册），未连接真实 Auth0/外部 OIDC 凭据（真实 IdP 联调需用户提供凭据与回调地址，归人工/部署验证）；OAuth 回调错误统一重定向默认语言 `/login?error=...`（英文用户错误提示语言前缀丢失为已知边界）；`OIDC_PROVIDER_ID=credential` 等保留/超长值视为无效配置；未新增依赖。
  - 验收证据：独立 Review Gate Pass（见 `artifacts/review-gate/2026-12-24-phase3-3b.md`）；`pnpm run check`/`lint`/`typecheck`/`test`/`build`/`lint:md`/`docs:build` 通过；`server/api/auth-oidc.test.ts` 5 用例（含回调路径 `/api/auth/callback/mock-oidc` 与篡改/缺失 state 拒绝）、`server/api/auth-oidc-disabled-registration.test.ts` 1 用例（`DISABLE_REGISTRATION=true` 拒绝邮箱与 OIDC 新注册）、`server/utils/oidc.test.ts` 7 用例（含保留 providerId/超长/明文 discovery/issuer query 校验）、`tests/unit/auth/auth-errors.test.ts` 4 用例通过；`pnpm run test:e2e`（含 auth-shell 新增 OIDC 隐藏/OAuth 错误提示/个人资料编辑、a11y 个人中心、auth-profile-visual）通过；UI 记录 `artifacts/ui-validation/2026-12-24-3b-ui-validation.md` 与 `artifacts/ui-validation/2026-12-24-3b/`。
- [x] **3C 旧库迁移与兼容** (Priority: High) — **已完成（2026-12-24）**
  - 范围：只读旧库迁移 CLI（SQLite/MySQL/PostgreSQL，ID 按 §7 推荐默认 A 保留旧数值 ID 字符串）、`--dry-run`/报告/备份回滚、旧 fixture 与测试、旧路由重定向、环境变量映射、真实 PostgreSQL/MySQL 容器验证。
  - 验收：dry-run 0 未解释丢失、样本导入可登录/旧 URL 兼容、源库只读、回滚演练、Review Gate Pass。
  - 进度：已完成（2026-12-24）；新增 `scripts/migrate-legacy.mjs` + `scripts/migrate/{constants,transform,adapters,runner,cli}.mjs`（`pnpm run migrate:legacy`）：源库只读（SQLite readonly+query_only / MySQL·PG 只读会话）、目标写入参数化事务、旧主键保留为字符串（§7 推荐默认 A）、旧 CustomQuery id/key 原样保留（缺失/重复 key 生成并告警）、旧 bcrypt 哈希不迁移、demo 用户/含凭据代理 URL/旧 accessToken 不迁移并计数告警、旧 HookLog data/headers 递归脱敏截断、关联表校验缺失引用、幂等重跑跳过已存在行、`--dry-run`/`--report`/`--backup`（SQLite）/`--admin-email`+`MIGRATION_ADMIN_PASSWORD` 引导管理员新密码（Better-Auth scrypt）；新增合成旧库 fixture（`tests/fixtures/legacy-db/legacy-{schema,data}.sql`）与转换/执行器/CLI 测试；新增旧 UI 路由 301 重定向（`server/middleware/legacy-routes.ts`，保留 locale 前缀与查询串）与旧环境变量兼容映射（`server/utils/env-compat.ts`：`DATABASE_*`→`DB_*`、`DATABASE_SSL`→`DB_SSL`、`SESSION_SECRET`→`BETTER_AUTH_SECRET`、`BASE_URL`→`BETTER_AUTH_URL`、`ENABLE_REGISTER`→`DISABLE_REGISTRATION` 反转、`AUTH0_*`→`OIDC_*` 且 providerId 默认 auth0；新变量优先）；修复 MySQL 迁移分支（反引号标识符、无临时表重建、`feed.url`/`article.guid` 前缀索引 512、布尔 0/1 默认、verification 表）并为 MySQL/PG 运行时增加 `DB_SSL` 支持。
  - 验证边界：真实 PostgreSQL/MySQL 使用本地容器（postgres:16-alpine / mysql:8.4）运行已提交的可选集成测试 `scripts/migrate/engines.integration.test.mjs`（`MIGRATION_ENGINE_SMOKE=1`）验证：MySQL/PG 新版迁移 up + undo（含 MySQL 回滚分支）+ re-run、SQLite fixture→PG/MySQL 目标迁移与幂等重跑、PG→MySQL 与 MySQL→PG 跨引擎目标迁移、PG/MySQL 作为只读源库→SQLite 目标迁移全部通过（日志 `artifacts/review-gate/2026-12-24-phase3-3c-container-verify.log`）；真实生产旧库数据迁移、旧 REST API 全量兼容、旧会话/下载文件本体迁移不在自动范围（旧 API 兼容为非目标；真实迁移需人工在备份副本上执行）；真实 Auth0 凭据联调仍待人工。
  - 验收证据：独立 Review Gate Round 1 Reject → 修复（MySQL 回滚反引号、跨引擎时间格式、备份 API、同库拒绝、旧 accessToken 告警、demo 用户数据跳过、CustomQuery 重复 key dry-run 检测、错误脱敏、TLS 默认校验证书、AUTH0_BASE_URL 不映射 issuer 等）→ 复审收口（见 `artifacts/review-gate/2026-12-24-phase3-3c.md`）；`pnpm run check`/`lint`/`typecheck`/`test`/`build`/`lint:md`/`docs:build` 通过；`scripts/migrate/{transform,runner,adapters}.test.mjs`、`server/utils/{legacy-routes,env-compat}.test.ts`、`server/database/hook-schema-migration.test.ts` 通过；`tests/e2e/legacy-routes.spec.ts` 通过；容器实测日志见 `artifacts/review-gate/2026-12-24-phase3-3c-container-verify.log` 与 `docs/usage.md`。
- [x] **3D 交付与发布准备** (Priority: High) — **已完成（2026-12-25）**
  - 范围：Docker/Compose 加固与容器冒烟、备份恢复演练、部署/升级/迁移/回退文档、发布 checklist（不自动发布）。
  - 验收：容器/Compose smoke、文档检查、全量门禁与 Review Gate Pass；发布授权待用户确认。
  - 进度：已完成（2026-12-25）；`docker-compose.yml` 加固（`read_only: true` + `tmpfs /tmp`、`cap_drop: ALL`、`no-new-privileges`、`init: true`、`pids_limit: 512`、`mem_limit`/`cpus` 可配置、`stop_grace_period: 30s`、可选 `TRUSTED_PROXIES`/`DISABLE_REGISTRATION`/`MAX_FEEDS_PER_USER`/`OIDC_*`/`DB_SSL` 透传、SQLite/下载命名卷）；`Dockerfile` 增加 `STOPSIGNAL SIGTERM`；新增 `scripts/verify/docker-smoke.mjs`（`pnpm run verify:docker -- --build`）真实容器冒烟与备份/恢复演练（只读根、健康检查、迁移、注册/登录/会话、SQLite 卷写入、根只读/tmp 可写、停止重启持久化、备份卷到新卷恢复并验证登录与数据）；`docs/usage.md` 新增 Docker 加固/反向代理与 HTTPS/升级与回退/备份与恢复演练/发布 checklist；`tests/unit/security/hardening.test.ts` 锁定 Dockerfile/compose/.dockerignore/发布工作流不自动发布基线。
  - 验证边界：本机 Docker 构建受外部网络（Alpine/npm 源 TLS 超时与 node-gyp 下载超时）影响时如实记录；Compose 配置校验与加固测试始终可复现；真实生产发布/镜像推送/Release 工作流启用不在自动范围（需用户明确授权）。
  - 验收证据：独立 Review Gate 复审收口（见 `artifacts/review-gate/2026-12-25-phase3-3d.md`）；`docker compose config` 通过；`pnpm run check`/`lint`/`typecheck`/`test`/`build`/`lint:md`/`docs:build` 通过；`tests/unit/security/hardening.test.ts` 通过；容器冒烟与备份恢复演练记录见 `artifacts/review-gate/2026-12-25-phase3-3d-docker-smoke.log` 与 Review 记录。

## 新定位承接 · 阶段 2（已完成，2026-12-22）

> **用户已确认裁定（2026-12-22，作为实施依据）**：
>
> 1. Docker 修复不作为阶段 2 前置；当前不阻塞阶段 2，可延后到阶段 3D 前或适合时处理（上 CI/推送前可暂不管）。
> 2. Hook 出站采用独立 SSRF 环境变量口径：`SSRF_GUARD_ENABLED` 默认 true、`SSRF_ALLOW_PRIVATE_NETWORK` 默认 false、支持允许/拒绝 CIDR，与现有 `ALLOW_PRIVATE_FEED_URLS` 分离。
> 3. 引入规划中依赖（feedsmith / xregexp / @cao-mei-you-ren/qbittorrent / parse-torrent / file-type / turndown / better-bytes 或自写 bytes helper）；AI 客户端自建 HTTP，不引入 openai SDK；token 估算优先评估 gpt-tokenizer，否则使用近似函数；每个依赖实现前完成供应链审查并锁版本，核对/必要时升级 `push-all-in-one`。
> 4. `HookLog` 仅记录 notification / webhook，其他类型走应用日志。
> 5. 自定义查询采用有界候选集后过滤再取 limit；空 pubDate 安全跳过。
> 6. BitTorrent `autoRemove` 仅作用于受管资源或默认关闭/显式确认；新增可配置 `RESOURCE_MAX_FILE_SIZE` 默认上限（0 禁用）。
> 7. 反转触发生产环境不发送 stack/cause，仅非生产环境保留。
> 8. 现在正式立项并开始实施。
>
> **推送前强制纪律**：推送必须经用户明确确认；推送前须检查远端可得性、确认不含秘密/环境变量/密钥，并完成安全审计与 UI 审计；不得自动 push、发布或创建 PR/issue。本轮仅本地提交。

- [x] **2A 数据模型、共享类型与校验** (Priority: High)
  - 范围：新增 Hook / HookLog / CustomQuery / Resource / DailyCount 实体与显式连接表、数据库注册、SQLite/PostgreSQL/MySQL 分支迁移与回滚；`lib/hooks` 类型/常量/filter-out 语义、`lib/utils/bytes`、Zod 配置/查询 Schema、旧配置 fixture 兼容与实体/迁移/单测。
  - 验收标准：实体关系/索引/唯一约束/级联与 SET NULL 测试通过；迁移 SQLite 全量执行、重复执行幂等、可回滚再应用，PG/MySQL 分支 SQL 断言通过；6 类旧 Hook fixture 与 CustomQuery fixture 可解析且保留未知配置字段；filter/filterout 与旧语义对齐；`lint`/`typecheck`/`test`/`build` 通过；独立 Review Gate Pass。
  - 进度：已完成（2026-12-22）；已新增 `xregexp@5.1.3`、升级并锁定 `push-all-in-one@4.7.2`（含 WPush 渠道兼容，供应链校验通过），`engines.node` 同步为 `^22.23.4 || ^24.22.1 || >=26.12.1`（Docker 基座 Node 24.18 低于该范围，待 Docker 交付链修复时一并升级，不作为本轮前置）。
  - 验证边界：SQLite 已做迁移全量执行/幂等/回滚再应用实测；PostgreSQL/MySQL 分支仅做 SQL 静态断言，未连接真实实例执行（MySQL 双引号标识符/表达式默认值为既有迁移基线限制，后续真实实例验证或交付前补齐）；未读取真实密钥。
  - 验收证据：提交 `dd15821`（依赖）、`3096d53`（共享过滤/类型/bytes）、`f7372ae`（实体/迁移/注册）、`26b52ca`（Zod Schema）、`50d54f2`（共享校验与旧配置测试）、`3dc418a`（实体/迁移测试）；独立 Review Gate Round 2 Pass，记录 `artifacts/review-gate/2026-12-22-phase2-2a-hook-model-schema.md`；验证：`pnpm test` 24 files / 181 tests passed、`lint` 0 error、`typecheck`/`build`/`check`/`docs:build`/`lint-md` 通过、`frozen-lockfile` 通过、`git diff --check` 无输出（Node `v24.22.1`）。

- [x] **2B 出站安全、通知包装、队列、日志与触发挂点** (Priority: High)
  - 范围：共享出站 HTTP/SSRF 守卫（连接时校验/重定向/私网 env）、push-all-in-one 本地/远程包装、Hook 队列/并发/超时、HookLog 脱敏/截断与写入、保留清理任务、FeedFetchService 正常/反转派发挂点。
  - 验收标准：SSRF/密钥脱敏/队列优先级/清理幂等/跨用户不触发测试与本地 mock；Review Gate Pass。
  - 进度：已完成（2026-12-22）；新增 `lib/outbound/{url-guard,request}.ts`、`server/services/{hook-secret,hook-log-sanitize,hook-queue,hook-log.service,hook-engine.service,hook-cleanup.service,hook-notification}.ts`、`server/tasks/hook-retention.ts`、`lib/hooks/article-format.ts`，修改 `server/services/feed-fetch.service.ts`（正常/反转派发挂点）与 `nuxt.config.ts`（每日 04:00 `hook-retention`），同步 `.env.example`/`docs/usage.md`；按 2B 范围实现 notification/webhook 基础执行，regular/aiSummary/download/bitTorrent 执行器留待 2C/2D；未新增依赖、未修改 `AGENTS.md`/`.env`、未读取真实密钥。独立 Review Gate Round 1 Reject（RG-B01 通知代理字段 SSRF、RG-B02 解压输出上限、RG-B03 渠道凭据字段掩码）已全部修复并补齐测试，Round 2 Pass（同时关闭 RG-W01/02/03/04/06/07/08）。
  - 验证边界：SSRF 与通知/Webhook 测试均为本地 mock/本地 HTTP/SOCKS5 代理测试，不访问真实外网；未覆盖 HTTPS-over-HTTP/SOCKS 代理真实 TLS 链路；`htmlToMarkdown` 采用无新增依赖的轻量实现，与旧版 Turndown 在复杂 HTML/嵌套标签上存在差异，列为 2C 前补强项（RG-W05，需用旧版夹具对照）；反转限流“计数后入队”非原子，2C 评估同 feed 去抖（RG-S04）；未连接真实 qBittorrent/OpenAI/邮件/通知渠道；PostgreSQL/MySQL 未连接真实实例（2B 不含 schema 变更）；进程内队列/清理按单实例幂等口径验证，未做多实例并发实测；未跑浏览器 E2E（无 UI 变更）。
  - 验收证据：独立 Review Gate Round 2 Pass，记录 `artifacts/review-gate/2026-12-22-phase2-2b-outbound-hooks.md`；验证：`pnpm test` 43 files / 369 tests passed（含新增 SSRF/请求/脱敏/密钥/队列/日志/清理/引擎/通知/抓取挂点测试）、`lint` 0 error（9 个既有 warning）、`typecheck`/`build`/`check`/`docs:build`/`lint:md`/`git diff --check` 通过（Node `v24.22.1`）；本地提交批次：`a59191d`（SSRF 守卫）、`d64b9bf`（出站请求层）、`c0ea42d`（文章格式化）、`97d455f`（密钥/日志脱敏）、`9013016`（HookLog/清理服务）、`2a0eef3`（Hook 队列）、`d8d12b0`（通知包装）、`195b054`（执行引擎）、`c0a4523`（抓取挂点/保留任务），文档与规划收口随本次 docs 提交更新（未 push）。

- [x] **2C 轻量 Hook、AI Hook 与反转触发** (Priority: High)
  - 范围：notification / webhook / regular / aiSummary 执行器；Hook CRUD/options API 与 HookLog 只读 API；反转通知/Webhook；配置脱敏与掩码保留。
  - 验收标准：旧语义/配置校验/反转限流/密钥不泄漏/CRUD 用户隔离与关联越权测试、外部服务 mock；Review Gate Pass。
  - 进度：已完成（2026-12-22）；RG-W05 前置以 jsdom DOM 解析重写 `htmlToMarkdown`；新增 `lib/hooks/{token,ai-prompts}.ts`、`server/services/executors/{regular,ai-summary}.executor.ts`、`hook-crud.service.ts` 与 `/api/hooks`、`/api/hook-logs` 路由；Hook 引擎接入 regular/aiSummary 与通知等待 AI 摘要，HookLog 增加摘要/详情查询；未新增依赖（token 为近似估算，AI 使用自建出站 HTTP）。
  - 验证边界与残留（Review 非阻塞 warning）：本地 mock 测试不访问真实外网；AI 摘要默认重试退避累计超 1h 且可能受队列 10 分钟超时影响、分类分段部分成功仍写回部分标签、regular 批量保存位于单篇隔离外、HookLog 关联文章未二次按 userId 过滤，登记后续收敛。
  - 验收证据：提交 `aa1e3cd`（RG-W05 DOM Markdown）、`1c8a630`（regular/AI 执行器）、`eeb1f30`（Hook/HookLog API）；独立 Review Gate Pass `artifacts/review-gate/2026-12-22-phase2-2c-hooks-ai-api.md`；`pnpm test` 全量与 `hooks-api.test.ts` 集成通过。

- [x] **2D 下载 / BitTorrent Hook 与资源服务** (Priority: High)
  - 范围：download / bitTorrent 执行器、ResourceService 与资源 API、`RESOURCE_MAX_FILE_SIZE` 上限、受管 autoRemove 边界、资源/日志保留清理。
  - 验收标准：本地 mock 文件服务与 qBittorrent 测试、路径/文件引用保护/用户隔离；Review Gate Pass。
  - 进度：已完成（2026-12-22）；新增 `lib/outbound/download.ts`（流式下载/MD5/大小上限）、`server/services/{resource.service,qbittorrent.client}.ts`、`executors/{download,bit-torrent,torrent-parser}.ts`、`/api/resources` 只读/删除 API；`hook-cleanup` 接入过期资源与孤儿文件清理；自实现最小 qBittorrent WebAPI 与种子/磁力解析，未新增依赖。
  - 验证边界与残留（Review 非阻塞 warning）：本地 mock 文件服务/qBittorrent 不访问真实外网；同一 URL 并发下载存在 `.part` 竞态、autoRemove 后 Resource 状态未同步与 qBittorrent 实例绑定不足、add 200 `Fails.`/会话过期重登未处理、引用保护按 URL 包含非成功记录与跨用户 skip 复用 path、已存在文件分支未二次校验 `maxFileSize`、未知大小轮询耗尽仍为 unknown，登记后续修复。
  - 验收证据：提交 `9db4c7a`；独立 Review Gate Pass `artifacts/review-gate/2026-12-22-phase2-2d-download-bittorrent-resources.md`；下载/BT/资源/清理定向测试与 `custom-query-api.test.ts` Resources 断言通过。

- [x] **2E 自定义查询服务、输出与 CRUD/公开接口** (Priority: High)
  - 范围：CustomQuery CRUD（scope/format/AI 开关/关系归属/key 生成不可变/URL 派生/缓存失效）；查询解析（有界候选集/空 pubDate 安全）；RSS 2.0 / Atom / JSON Feed 输出与精确响应头；`GET /api/custom-query/rss/:id?key=` 兼容（恒定时间比较、无 envelope）。
  - 验收标准：三格式输出/旧契约/key 授权/缓存/跨用户隔离测试；Review Gate Pass。
  - 进度：已完成（2026-12-22）；新增 `lib/custom-query/{data-item,serializers}.ts`、`server/services/{custom-query.service,custom-query-cache}.ts`、`/api/custom-queries` CRUD 与公开 `/api/custom-query/rss/:id` 路由；自实现三种格式序列化与有界候选集查询（无 feedsmith 新依赖），支持 `PUBLIC_BASE_URL` 派生、恒定时间 key 比较与内存 TTL/LRU 缓存。
  - 验证边界与残留（Review 非阻塞 warning）：公开路由未绑定用户检查早于 key 比较导致错误文案可区分、XML 序列化未过滤 XML 1.0 非法控制字符，登记后续修复；缓存为单实例内存实现、重启失效。
  - 验收证据：提交 `0a871ed`；独立 Review Gate Pass `artifacts/review-gate/2026-12-22-phase2-2e-custom-query.md`；`custom-query-api.test.ts` 与其他定向/全量测试通过。

- [x] **2F 页面、导航、i18n、E2E 与浏览器验证** (Priority: High)
  - 范围：`/hooks`、`/custom-queries`、`/resources`、`/hook-logs` 页面与组件、共享 filter 编辑、侧栏入口、双语词条、E2E/a11y/暗色/移动端/截图证据；文档更新与阶段收口。
  - 验收标准：`test:e2e`/`test:a11y`/`check`/`lint-md`/`docs:build` 通过，外部触发流程 mock，独立 Review Gate Pass。
  - 进度：已完成（2026-12-22）；新增 4 个页面、共享过滤条件编辑器、Hook/CustomQuery 表单抽屉、HookLog 详情抽屉、侧栏 4 个入口与 hooks/customQueries/resources/hookLogs 双语词条；新增 `stage2.spec.ts`、`stage2-visual.spec.ts` 并扩展 a11y 测试；证据见 `artifacts/ui-validation/2026-12-22-stage2-ui-validation.md` 与 `artifacts/ui-validation/2026-12-22-stage2/` 截图。
  - 验证边界与残留（Review 非阻塞 warning）：4 页面错误态与空态未互斥、Hook 表单“留空保留密钥”提示与编辑态必填校验冲突、`/hook-logs` 尚缺 hook/feed 筛选、表单校验失败/未登录跳转/错误态 E2E 覆盖不足、日志 E2E 需等待终态而非仅存在，登记后续修复；本地 Playwright 1260 使用已有 1259 浏览器缓存兼容映射完成验证，CI 按标准安装。
  - 验收证据：提交 `415e442`（Hook 页/共享组件/词条）、`5ae312e`（查询/资源/日志页）、`8ae4c4b`（E2E/视觉/a11y）；独立 Review Gate Pass `artifacts/review-gate/2026-12-22-phase2-2f-pages-e2e.md`；`pnpm test` 57 files / 426 tests passed；E2E stage2 12 passed、a11y-theme-i18n 18 passed、stage2-visual 3 passed；`lint` 0 error / 9 既有 warning，`typecheck`/`build`/`check`/`docs:build`/`lint:md`/`git diff --check` 通过。

## 新定位承接 · 阶段 1（2026-12-21 用户确认按方案推进）

> 用户 2026-12-21 确认按 4 项决策推荐与四阶段方案推进；4 项决策细化与 S1.0/S1.1 实施就绪计划见 [决策细化与实施就绪计划（草案）](./drafts/2026-12-21-decision-options-and-s1-implementation-ready-plan.md)，总体切片见 [四阶段实施方案（草案）](./drafts/2026-12-20-caomei-ui-1.9.0-four-stage-implementation-plan.md) 与 [积压池新定位条目](./backlog.md#新定位承接-四阶段实施方案-用户-2026-12-20-已采纳方向-已立项推进)。

- [x] **确认四阶段实施方案与阶段 1 首个实施切片（S1.0/S1.1）** (Priority: High)
  - 范围：审阅[决策细化与实施就绪计划](./drafts/2026-12-21-decision-options-and-s1-implementation-ready-plan.md)的 4 项决策选项与 S1.0/S1.1 文件级计划；确认阶段 1 先做 `caomei-ui@1.9.0` 基座接入 + 登录/应用壳，随后 `/feeds` 样板页；确认是否同步最小化 AI 基建。
  - 状态：已确认（2026-12-21），进入 S1.0 实施。

- [x] **S1.0 预检与 caomei-ui 1.9.0 基座** (Priority: High)
  - 范围：Node engines `>=22`（CI/Docker 对齐 Node 24）、精确锁定 `caomei-ui@1.9.0` + `@lucide/vue`、`caomei-ui/nuxt` 模块与品牌主题、`assets/css/main.css` token 桥接、PrimeVue 白名单共存、`useAppTheme` 兼容重命名、最小 UI 规范/测试规范同步。
  - 验收标准：`lint`/`typecheck`/`test`/`build` 通过；真实浏览器 computed style/主题 token/SSR 冒烟与页面无 console/page error；现有 PrimeVue 页面无回归；未迁移页面/未移除 PrimeVue。
  - 状态：已完成（2026-12-21）；验证证据见 `artifacts/ui-validation/2026-12-21-s1.0-ui-validation.md`，独立 Review Gate 记录见 `artifacts/review-gate/2026-12-21-s1.0-caomei-ui-baseline.md`。

- [x] **S1.1 应用壳 + 登录/注册 + 主题/i18n/a11y 基线** (Priority: High)
  - 范围：根 Provider（Caomei Config/Toast/Confirm/Tooltip + 项目三态主题 + PrimeVue 旧页兼容）、响应式应用壳（default/auth 布局、header/sidebar/theme-toggle/language-switcher）、`/login`/`/register`/`/`/`about` 页、三态主题（SSR 防 FOUC）、`@nuxtjs/i18n`（zh-CN 默认 + en-US，`prefix_except_default`）、`use-auth` 的 `isAdmin` 与全局鉴权中间件、Playwright/axe 基线、文档与 AI 基建最小同步。
  - 验收标准：应用壳/认证/首页仅用 caomei-ui；登录/注册/退出/会话恢复/重定向/`isAdmin` 正确；zh-CN/en-US 切换与 `<html lang>` 正确；浅/深/system 主题持久化无 FOUC；1440/768/390 无横向溢出，skip link/landmark/可访问名/表单关联通过，axe 无 serious/critical；lint/typecheck/test/build/test:e2e 全绿，旧 PrimeVue 页面仍可服务。
  - 状态：已完成（2026-12-21）；验证证据见 `artifacts/ui-validation/2026-12-21-s1.1-ui-validation.md` 与 `artifacts/ui-validation/2026-12-21-s1.1/`，独立 Review Gate 记录见 `artifacts/review-gate/2026-12-21-s1.1-auth-shell-i18n-a11y.md`。

- [x] **S1.2 `/feeds` 样板页** (Priority: High)
  - 范围：caomei-ui 列表/筛选/分页、快速添加预览、编辑/新建抽屉、启停/刷新/删除、OPML 导入导出 API+UI、OPML 纯函数与单测、E2E；移除 `/feeds` PrimeVue/中文硬编码。
  - 状态：已完成（2026-12-21，提交 feat(feeds) + 修复；证据见 artifacts/ui-validation/2026-12-21-s1.4/、API 集成测试与 E2E；独立 Review Gate Pass，记录见 artifacts/review-gate/2026-12-21-s1.2-s1.4-phase1-closeout.md）。

- [x] **S1.3 分类/文章/首页/代理/个人中心页重做** (Priority: High)
  - 范围：categories CRUD、articles 筛选/批量已读/详情 Dialog maximizable/移动卡片、首页工作台统计/最近文章、proxy-configs CRUD、personal 账户/改密；sidebar 导航更新；全部 caomei-ui + i18n。
  - 状态：已完成（2026-12-21，提交 feat(ui) + 806e421 修复；Playwright/axe 业务页覆盖通过；独立 Review Gate Pass，记录见 artifacts/review-gate/2026-12-21-s1.2-s1.4-phase1-closeout.md）。

- [x] **S1.4 PrimeVue 清理与阶段 1 收口** (Priority: High)
  - 范围：删除 plugins/primevue.ts 与 PrimeVue 依赖、移除布局兼容挂载与旧主题变量、新增 `pnpm run check`（UI 残留 + i18n parity）并接入 CI、重写 docs/design/ui-framework.md、同步文档与阶段收口；证据 artifacts/ui-validation/2026-12-21-s1.4/ 与 artifacts/ui-validation/2026-12-21-s1.4-ui-validation.md。
  - 状态：实现与全量验证完成（2026-12-21，Review Gate 记录见 artifacts/review-gate/2026-12-21-s1.2-s1.4-phase1-closeout.md）。

## 当前迭代：Phase 2 RSS 核心引擎 (RSS Core & Harvesting)

> 已完成子项：数据模型与数据库（迭代 1）已归档至 [待办归档](./todo-archive.md)。

### 1) RSS 采集与解析 (Harvesting & Parsing)

- [x] **RSS 拉取与解析** (Priority: High)
  - [x] 集成 `rss-parser`，实现支持 HTTP 代理的 RSS/Atom 拉取（对齐旧版 `proxy-config` 复用）。
  - [x] 实现基于 GUID 的防重复入库与内容哈希兜底。
  - [x] 对齐旧版 `isFetchFullText`：集成 `jsdom` + `DOMPurify` 自动抓取全文并做 XSS 过滤。
  - [x] **验收标准**: 通过测试夹具验证解析、去重、全文抓取三条主链路。

- [x] **抓取调度任务 (rss-fetch)** (Priority: High)
  - [x] 基于 Nitro Tasks 实现 `rss-fetch` 周期任务，支持按订阅源 cron 频率配置（对齐旧版 `RssCron`）。
  - [x] 集成 `p-queue` 控制并发抓取，指数退避重试失败订阅源。
  - [x] 抓取失败时记录错误状态到 `Feed.last_error_*`，成功时更新 `last_fetched_at`。
  - [x] **验收标准**: 后台任务日志输出抓取统计（成功/失败/新增文章数），失败订阅源自动重试。

> 迭代 2 已完成：`lib/rss/` 纯逻辑层（解析/去重/全文/代理）、`server/services/feed-fetch.service.ts` 采集主链路、
> `server/services/feed-scheduler.service.ts` 调度（cron 到期 + p-queue）、`server/tasks/rss-fetch.ts`（每 5 分钟轮询）。
> 审计登记的风险项见下方迭代 3 待办。

### 2) API 与页面 (API & Pages)

- [x] **Feed / Category / Article API** (Priority: High)
  - [x] 实现订阅源 CRUD（含手动刷新）、分类 CRUD、文章查询/删除/标记已读接口。
  - [x] 实现 ProxyConfig CRUD API，支持 HTTP/HTTPS/SOCKS 类型与用户隔离。
  - [x] 全部接口遵循统一响应结构与 `zod` 校验。
  - [x] **验收标准**: API 单测覆盖 CRUD 主链路，非法参数返回 400，代理配置 API 通过测试。
  - [x] **风险项（审计 RG-W01）已处置**: 详情接口出口统一 DOMPurify 清洗（`articles/[id].get.ts`），列表 `select` 裁剪 content；页面 `v-html` 仅渲染详情内容（含 eslint 豁免注释声明边界）。
  - [x] **风险项（审计 RG-W02）已处置**: `feed-fetch.service.ts` 模块级 in-flight 注册表（跨实例共享，覆盖手动刷新/调度 tick 重叠），附跨实例并发回归测试。

- [x] **基础页面** (Priority: Medium)
  - [x] 实现订阅管理、分类管理、文章列表页面（基于 PrimeVue）。
  - [x] **验收标准**: 页面在暗黑模式下无样式异常，移动端布局正常。
  - [x] **验证方式**: production 构建 e2e 页面 SSR 渲染（3 例骨架断言）+ 暗色模式样式变量断言；浏览器视觉/交互验证（Dialog/toast/DataTable 交互）受本机 dev 服务器环境限制未执行，登记后续补跑（W4）。

> 迭代 3 已完成：21 个 API 路由（含鉴权与用户隔离）、3 个 PrimeVue 页面、认证基础设施修复
> （better-auth 改用 Kysely adapter + snake_case 字段映射，Phase 1 遗留缺陷）。
> 待补跑登记：① updateArticleReadSchema 空对象（默认已读）定向用例（N5）；② 浏览器视觉/交互验证（W4）。

## 本迭代完成定义 (DoD)

- [x] `docs/plan/migration.md` 中 Phase 2 对应条目状态同步为"进行中/已迁移"（功能迁移矩阵与数据模型映射表已同步）。
- [x] 核心能力具备最小可演示流程（接口 + 测试 + 文档）。