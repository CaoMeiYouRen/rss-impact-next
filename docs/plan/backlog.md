# RSS Impact Next 积压待办 (Backlog)

> 本文件承接未进入当前迭代的待办，是积压待办池。来源包括：
>
> - [路线图](./roadmap.md) 中尚未排期的阶段规划条目；
> - [迁移方案](./migration.md) 中状态为"规划中"的迁移条目；
> - 迭代过程中被延期的具体事项（对齐 [AI 协作规范](../standards/ai-collaboration.md) 的"默认延期的范围"）。
>
> 条目状态以来源文件为准；由 `@product-manager` 评估后，按优先级进入 [当前待办](./todo.md)。

## 新定位承接：四阶段实施方案（用户 2026-12-20 已采纳方向，已立项推进）

> 来源：用户 2026-12-20 采纳新定位、4 阶段顺序与范围，并确定第一步为“先引入 `caomei-ui@1.9.0`，再逐步推进 UI 重构”；2026-12-21 确认按 4 项决策推荐与四阶段方案推进。
> 状态：**阶段 1 已完成**：S1.0 基座与 S1.1 应用壳/登录/注册/主题/i18n/a11y 基线已完成（证据见 `artifacts/ui-validation/2026-12-21-s1.0-ui-validation.md`、`artifacts/ui-validation/2026-12-21-s1.1-ui-validation.md`；Review Gate 记录见 `artifacts/review-gate/2026-12-21-s1.1-auth-shell-i18n-a11y.md`）；S1.2–S1.4 已完成（业务页重做与 PrimeVue 移除，证据见 `artifacts/ui-validation/2026-12-21-s1.4-ui-validation.md`；独立 Review Gate Pass 记录见 `artifacts/review-gate/2026-12-21-s1.2-s1.4-phase1-closeout.md`）；**阶段 2 已完成（2A–2F，2026-12-22；完成记录与验证边界见 `docs/plan/todo.md` 阶段 2 章节及 `artifacts/review-gate/2026-12-22-phase2-*.md`）**；**阶段 3 已于 2026-12-24 获用户授权正式立项并按方案 B 实施（3S-A/3S-B/3A/3B/3C/3D 全部完成，阶段 3 收口（Review Gate 复审收口），详见 `docs/plan/todo.md` 阶段 3 章节；旧库 ID 按 §7 推荐默认 A 保留，真实生产迁移待人工在备份副本确认执行）**；阶段 4 已于 2026-12-26 正式立项（组合 1：页面抓取阶段 A + 仓库卫生 D），并于 2026-12-30 完成归档（A1–A6/D1/D3 完成；D2/D4/D5 保留待裁定/阻塞；详见 `todo-archive.md`）。
> 方案文档：[决策细化与 S1.0/S1.1 实施就绪计划（2026-12-21）](./drafts/2026-12-21-decision-options-and-s1-implementation-ready-plan.md)、[四阶段实施方案（草案）](./drafts/2026-12-20-caomei-ui-1.9.0-four-stage-implementation-plan.md)、[阶段 3 实施规划草案（2026-12-24）](./drafts/2026-12-24-phase3-admin-migration-delivery-implementation-plan.md)、[UI/UX 与 caomei-ui 迁移方案（草案）](../design/drafts/2026-12-20-ui-experience-redesign.md)、[新定位规划候选（方向已采纳）](./drafts/2026-12-20-repositioning-next-phase-candidates.md)。
> 以下条目按 4 阶段顺序保留；阶段 1 按切片进入 `todo.md`，旧 Phase 3~6 条目由后续确认决定归档/重排。

- [x] **阶段 1：caomei-ui 1.9.0 接入 + UI/UX 基线 + 现有 RSS 核心重做**（估算 15–22 人日）
  - 进度：S1.0（完成）→ S1.1 应用壳/登录/注册/主题/i18n/a11y（完成）→ S1.2 `/feeds` 样板页、S1.3 分类/文章/首页/代理/个人页、S1.4 移除 PrimeVue/文档/收口（已完成，独立 Review Gate Pass，记录见 `artifacts/review-gate/2026-12-21-s1.2-s1.4-phase1-closeout.md`）。
  - 前置：已确认方案与决策（i18n zh-CN/en-US、admin 边界、旧库迁移、AI 范围）；Node >=22 与 CI Node 24 已对齐；Dockerfile/compose 已重写为 Nuxt `.output` 方案（不再引用旧 `scripts/minify-docker.mjs`）。
  - 验收：见实施方案 §3 与 S1.0–S1.4 验收标准；S1.1 起 Playwright + axe 基线已落地，独立 Review Gate 按切片执行。
  - 风险/放弃：见实施方案 §3.9；caomei-ui 阻塞可按切片暂停回退，不引入第二套长期 UI 库。
- [x] **阶段 2：Hook 与自定义查询承接**（2026-12-22 正式立项，2026-12-22 已完成 2A–2F，估算 20–32 人日）
  - 状态：**已完成（2026-12-22）**；2A–2F 均已完成并独立 Review Gate Pass，完成记录/验证边界/残余登记见 `docs/plan/todo.md` 阶段 2 章节与 `artifacts/review-gate/2026-12-22-phase2-*.md`；规划依据见 [阶段 2 实施规划（2026-12-21）](./drafts/2026-12-21-phase2-hook-custom-query-implementation-plan.md)，用户已确认规划及 §8 全部裁定（裁定记录见 `todo.md` 阶段 2 章节）。
  - 切片：2A 实体/迁移/共享校验 → 2B 出站安全/队列/日志/触发挂点 → 2C 通知/Webhook/正则/AI + 反转触发 → 2D 下载/BitTorrent/资源 → 2E 自定义查询输出（RSS/Atom/JSON + key 兼容）→ 2F 页面（hooks/custom-queries/resources/hook-logs）/i18n/E2E。
  - 前置：阶段 1 设计系统/i18n/表单模式；旧版 Hook/CustomQuery 字段语义；依赖安全评估；Docker 交付不作为阶段 2 前置（Docker/CI 已在阶段 2 期间独立加固，阶段 3D 继续交付演练）。
  - 验收：旧版核心能力对等、配置校验/SSRF/日志脱敏/用户隔离测试、页面浏览器验证与 Review Gate；推送前须经用户确认并完成安全审计、UI 审计与秘密数据检查。
- [ ] **阶段 3：残余收敛 + 管理端 + 旧库迁移 + 交付**（估算 15–23.5 人日；**2026-12-24 已正式立项，方案 B 实施中，3S-A/3S-B/3A/3B/3C/3D 全部已完成（Review Gate 复审收口）**）
  - 状态：已立项（2026-12-24）；3S-A、3S-B、3A、3B、3C 与 3D（均 Review Gate 复审收口）全部完成（阶段 3 收口；不自动发布，首个公开发布待用户单独授权）；详见 [阶段 3 实施规划草案（2026-12-24）](./drafts/2026-12-24-phase3-admin-migration-delivery-implementation-plan.md) 与 `todo.md` 阶段 3 章节。
  - 前置：阶段 1/2 实体与页面；真实生产旧库样本（人工确认在备份副本执行）；§7 推荐默认已用于 3S/3A/3B/3C 实现，未明确项（demo、真实生产数据迁移执行、发布授权等）保持待裁定。
  - 验收：非管理员不可访问管理端；迁移 dry-run/样本验证与回滚；旧 CustomQuery URL 兼容；单 Docker 应用可用；不自动发布（首个发布需用户单独确认）。
- [ ] **后续候选：AI 友好增强（非当前阶段；原阶段 4 候选后置）**（估算 5–10 人日）
  - 候选：4A 阅读页摘要/翻译入口；4B 自然语言规则草稿（预览确认、不自动保存/执行）；旧 AI Hook 已在阶段 2 承接；不做工作流/Agent 套件。
  - 前置：阶段 2 AI 配置/调用封装；用户明确选择才启动。

## 阶段 2 残余与阶段 3 前加固候选（2026-12-24 登记；3S-A 已完成，其余待实施）

> 来源：`docs/plan/todo.md` 2A–2F 验证边界与 [阶段 3 实施规划草案](./drafts/2026-12-24-phase3-admin-migration-delivery-implementation-plan.md) §2.2/§5；3S-A、3S-B、3A、3B 与 3C 已完成并 Review Gate Pass（见 `todo.md`），其余仍为候选，不改变已完成阶段 2 的验收记录。

- [x] **3S-A 后端残余与安全加固（阶段 3 首切片，已完成 2026-12-24，详见 `todo.md`）**：`/api/feeds/import` 未认证 16MiB 缓冲、限流单实例/未知 auth 桶与 `TRUSTED_PROXIES` 文档、OPML 导入事务化与每用户订阅上限、AI 重试/分类部分写入/regular 隔离/HookLog 用户过滤、下载 `.part` 竞态与 autoRemove/引用保护/文件大小复核、CustomQuery 公开路由 key 校验顺序与 XML 控制字符清洗。
- [x] **3D 交付与发布准备（已完成 2026-12-25，详见 `todo.md`）**：Docker/Compose 加固（只读根+tmpfs/能力收敛/资源限制/卷/可选环境透传）、容器冒烟与备份恢复演练脚本、部署/升级/回退/反向代理/发布 checklist 文档；不自动发布。
- [x] **3C 旧库迁移与兼容（已完成 2026-12-24，详见 `todo.md`）**：离线只读迁移 CLI（SQLite/MySQL/PostgreSQL 源与目标、`--dry-run`/报告/SQLite 备份/管理员密码引导）、合成旧库 fixture 与测试、旧 CustomQuery id/key/URL 兼容、旧 UI 路由 301 重定向、旧环境变量映射、MySQL 迁移分支修复与真实 PG/MySQL 容器验证；真实生产旧库迁移与旧 API 全量兼容待人工/不在范围。
- [x] **3B 认证/账号补齐（已完成 2026-12-24，详见 `todo.md`）**：可选 OIDC/Auth0（Better-Auth `genericOAuth` + 环境变量开关 + 本地 mock provider 集成测试，未配置保持现状）、禁止按邮箱自动合并/冲突本地化提示、登录/注册第三方入口显隐、个人资料显示名称编辑；邮箱验证/密码重置/演示模式按 §7 推荐 A 暂缓。
- [x] **3A admin-only 管理端与日统计（已完成 2026-12-24，详见 `todo.md`）**：`/admin/users`、`/admin/system`、`/admin/daily-count` 页面与 `/api/admin/*`（admin-only 守卫）、用户 CRUD/自删与最后管理员保护/响应脱敏、系统信息脱敏/SQLite VACUUM/空订阅清理、DailyCount 聚合/重算/每日任务、侧栏入口、i18n/a11y/视觉/E2E。
- [x] **3S-B 错误码本地化、前端/E2E 与文档收敛（已完成 2026-12-24）**：API 稳定错误码与 `Accept-Language` 本地化基线；2F 页面错误/空态互斥、Hook 密钥提示、HookLog 筛选、表单/错误态/改密成功路径 E2E、日志终态等待；`migration.md` 状态同步（`AGENTS.md` 当前阶段同步需用户授权）。
- [ ] **待裁定/待人工项**：**首次发布暂缓（2026-12-29 用户裁定：先准备迁移与凭据，不执行生产迁移/真实联调/发布；准备项见 `docs/guide/{migration,credentials}-runbook.md` 与 `todo-archive.md`）**；真实生产旧库迁移执行（备份副本与窗口）、真实 OIDC/Auth0 凭据联调、`demo` 模式、旧 `accessToken`/API Token 是否另行迁移、正式发布授权、`AGENTS.md` 同步授权；**阶段 4 待裁定/阻塞：D2 Dependabot PR 同步/合并（6 个 open PR，需授权）、D4 Dependabot Updates 因 `minimatch` #11 medium（11.0.20→11.0.25）失败待评估、D5 发布 checklist 预演待授权**（D3 已完成：文档触发词已修 + Issue #31 已由机器人自动关闭）；3S/3A/3B/3C 已按 §7 推荐默认实施（ID 保留、限流单实例、错误本地化、OIDC 可选、跨引擎迁移容器实测），其余详见阶段 3 草案 §7。
- [ ] **后续候选（未排期）**：页面抓取阶段 B/C（浏览器 sidecar/扩展适配；阶段 A 已完成归档）；管理端全文诊断/手动重试（A6 按需另立）；AI 友好（4A/4B）；多实例共享限流/缓存（Redis）；Firefox/WebKit E2E；API 其他扩展字段（见各残余条目）。
  - 候选评估与组合推荐：[下一阶段规划评估（2026-12-26；组合 1 已立项，记录保留）](./drafts/2026-12-26-next-stage-planning-evaluation.md)。

## 页面抓取/全文抓取分层（阶段 A 已完成归档；阶段 B/C 候选）

> 来源：用户 2026-12-25 确认页面抓取分层方向；2026-12-26 决策卡 `dec_4bb70b61` 选择组合 1，**阶段 A 已随阶段 4 完成并归档（2026-12-30，详见 `todo-archive.md`），阶段 B/C 仍为未启动候选**（不引入浏览器 sidecar/Redis）。
> 方案草案：[页面抓取与全文抓取分层架构（候选草案）](./drafts/2026-12-25-page-fetching-fulltext-architecture.md)。
>
> 2026-12-26 用户决策卡 `dec_4bb70b61` 选择组合 1：**阶段 A（静态增强）已完成并归档（2026-12-30）**；阶段 B/C（浏览器 sidecar/扩展适配）仍未启动，保留候选。

- [x] **页面抓取/全文抓取分层架构（阶段 A 已完成归档；阶段 B/C 保留候选）**
  - 问题现状：当前全文抓取在文章入库前同步阻塞、每次抓取最多 50 篇、实例级并发 5（`MAX_FULLTEXT_ARTICLES=50`、`FULL_TEXT_CONCURRENCY=5`，跨实例不共享）、仅用 `jsdom` 从 `article/main/[role="main"]/body` 静态提取、缺 JS 渲染/质量判定/按域名限流，Hook 在入库后立即触发。
  - 目标与边界：RSS 快速入库 + 全文异步抓取；`lib/rss/fetcher.ts` 作为唯一出站入口（代理/SSRF/DNS 固定/重定向每跳校验/超时/体积限制）；遵守 robots/ToS，不绕过登录墙/付费墙/验证码/访问控制；浏览器渲染默认关闭且不进入应用进程。
  - 推荐分层：纯函数 extractor `extract(html, url)`（默认 Readability，Postlight 仅可选 adapter 且只吃已抓 HTML、禁止自行联网）→ 可选独立 Playwright sidecar（默认关闭、仅内网调用、Compose profile/外部服务适配、禁止私网/metadata/file scheme、资源与并发隔离）→ `auto` 模式仅在正文质量判定失败时回退浏览器 → 全文异步队列（共享队列 + 按域名限流、去重、429/`Retry-After` 退避）→ 文章记录 `fullTextStatus`/`fullTextSource`/`fullTextScore` 候选 → 依赖全文的 Hook 完成后触发或超时回退 RSS 原文 → 质量评分（长度/段落/链接密度/空壳页等）。
  - 候选影响：`lib/rss/fulltext.ts`、`lib/rss/fetcher.ts`、`server/services/feed-fetch.service.ts`、全文队列/质量评分模块、Article 实体与迁移、Compose/Docker 文档、管理端诊断候选；对应单测/集成/mock 渲染器/SSRF 用例见草案 §4。
  - 实施阶段建议：阶段 A 默认静态增强（无浏览器）已完成并归档（2026-12-30）→ 阶段 B 可选浏览器 sidecar → 阶段 C 扩展适配/外部服务；B/C 未排期、未获实施授权。
  - 待用户裁定（阶段 A 已采用默认实现并归档；以下主要针对 B/C）：是否保留 Postlight adapter；浏览器 sidecar 与外部服务取舍；何时进入后续阶段（详见草案 §6）。

## Phase 3 阅读与管理交互 (Reader Experience)

> 说明：以下 Phase 3–6 条目为旧版路线图历史条目，保留作迁移对照；其中已由新定位阶段 1/2 承接的能力见 `docs/plan/todo.md` 与 `docs/plan/migration.md`，未排期项按新定位阶段 3/4 与上方候选评估，不重复立项。
>
> 来源：[路线图 Phase 3](./roadmap.md#旧-phase-3-阅读与管理交互-reader-experience-历史条目-见-backlog-与新定位阶段)、[迁移方案 §4 功能迁移矩阵](./migration.md#_4-功能迁移矩阵)

- [ ] 界面交互：瀑布流/无限滚动文章列表，支持多种视图（卡片/列表）。
- [ ] 增强阅读：沉浸式阅读模式，支持正文重排与 Markdown 渲染。
- [ ] 快捷操作：批量标为已读、收藏状态同步、J/K 快捷键支持。
- [ ] 导入导出：完美兼容 OPML 1.0/2.0 标准与多级分类保持。
- [ ] 自定义查询：旧版核心差异化能力，支持查询条件并将结果输出为 RSS 2.0 / Atom / JSON Feed（含 AI 总结注入正文）。

> 对应迁移条目：阅读体验（列表视图、批量已读、收藏）、OPML 1.0/2.0 导入导出（含多级分类）、自定义查询 → RSS/Atom/JSON 输出、`Category`/`Feed` 多对多关联 `custom_query`。

## Phase 4 自动化 Hook 引擎 (Automation & Webhooks)

> 来源：[路线图 Phase 4](./roadmap.md#phase-4-自动化-hook-引擎-automation-webhooks)、[迁移方案 §4 功能迁移矩阵](./migration.md#_4-功能迁移矩阵)

- [ ] 规则引擎：支持逻辑组合触发条件（如：标题包含、作者匹配、分类筛选）与排除规则。
- [ ] Webhook Hook：支持自定义 Payload 模板与 Header，覆盖全部 HTTP 方法。
- [ ] Notification Hook：对齐旧版 push-all-in-one 渠道（Server 酱、自定义邮件、钉钉机器人、企业微信机器人）。
- [ ] 正则替换 Hook：对齐旧版 `regular` 能力，可替换正文内容与链接为代理地址。
- [ ] 反转触发：对齐旧版 `reverseTriggerHooks`，RSS 源出错时触发 Hook。
- [ ] 可观测性：Hook 执行生命周期追踪、重试机制（Exponential Backoff）与详细日志（对齐旧版 Webhook Log 页面）。

> 对应迁移条目：Hook 规则引擎（触发条件 + 排除规则）、Webhook Hook、Notification Hook（push-all-in-one）、正则替换 Hook、反转触发（`reverseTriggerHooks`）、Hook 执行日志与重试（`HookLog`、`hook_log_articles` 连接表）。

## Phase 5 高级扩展与 AI (Advanced & AI Integration)

> 来源：[路线图 Phase 5](./roadmap.md#phase-5-高级扩展与-ai-advanced-ai-integration)、[迁移方案 §4 功能迁移矩阵](./migration.md#_4-功能迁移矩阵)

- [ ] AI 增强：利用集成 AI 模型进行文章摘要、情感分析与自动标签，支持总结后推送与分类生成/翻译。
- [ ] 下载引擎：支持 MD5 过滤、后缀筛选与 BitTorrent 种子触发转发（qBittorrent、体积过滤、`mediaContent` tag）。
- [ ] 资源管理：对齐旧版 Resource 模块，管理下载文件与资源。
- [ ] 日统计：对齐旧版 Daily Count，记录每日抓取与 Hook 触发统计。
- [ ] 系统管理：对齐旧版 System / User 管理（管理员），提供系统信息、用户管理。
- [ ] 第三方登录：对齐旧版 Auth0 / 草梅 Auth（OIDC）一键登录。
- [ ] 缓存：对齐旧版 Redis 缓存（CacheService）。
- [ ] 多租户：完善用户隔离机制与 API Key 管理。

> 对应迁移条目：下载 Hook（md5/后缀过滤）、BitTorrent Hook（qBittorrent、体积过滤）、AI Hook（总结、总结后推送、分类生成/翻译）、资源管理（Resource）、日统计（DailyCount）、系统管理（OS 信息、用户管理）、Auth0 / OIDC 第三方登录、Redis 缓存。

## Phase 6 发布与交付 (Release & Delivery)

> 来源：[路线图 Phase 6](./roadmap.md#phase-6-发布与交付-release-delivery)、[迁移方案 §4 功能迁移矩阵](./migration.md#_4-功能迁移矩阵)

- [ ] Docker 与 `docker-compose` 完整验证。
- [ ] CI/CD 质量门禁（Lint/Typecheck/Test）。
- [ ] 文档站与使用手册完善。
- [ ] 首个公开可用版本发布。

> 对应迁移条目：Docker 部署与 CI/CD 质量门禁。

## 延期事项（无阶段归属）

_当前无。迭代过程中被延期的具体事项记录于此，每条注明来源背景。_
