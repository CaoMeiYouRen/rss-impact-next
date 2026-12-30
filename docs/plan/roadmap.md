# RSS Impact Next 路线图

## 1. 项目愿景

`rss-impact-next` 是 RSS Impact 的下一代全栈重构版本，目标是在 Nuxt 全栈架构下，逐步迁移并增强旧版 `rss-impact-web` + `rss-impact-server` 的核心能力：

- RSS 订阅管理
- Hook 自动化引擎（通知 / Webhook / 下载 / BitTorrent / AI / 正则替换）
- 多用户与权限体系
- 自定义查询与 OPML 导入导出
- 可部署、可扩展、可测试的工程基础

> 旧版能力迁移的完整对照与实施依据见 [迁移方案](./migration.md)。

## 2. 当前状态（2026-12）

- 已完成：Phase 0（基础骨架）、Phase 1（工程基础设施）。
  - 工程基础设施：统一响应/校验/错误处理、TypeORM 多数据库层、Better-Auth 认证、PrimeVue 基础布局、Nitro Tasks 后台任务骨架、用户/会话/账户实体。
  - 工程优化：文件结构调整（`server/database/` 数据库层集中、`lib/` 库代码、`server/routes/` 路由分层、测试就近放置）、`@/` 路径别名统一、Vitest 超时配置。
- 已完成：新定位承接 · 阶段 1（S1.0–S1.4 已完成，PrimeVue 已移除；独立 Review Gate Pass，记录见 `artifacts/review-gate/2026-12-21-s1.2-s1.4-phase1-closeout.md`）。
- 已完成：新定位承接 · 阶段 2（Hook 与自定义查询承接；2026-12-22 完成 2A–2F，见 `todo.md` 与 [阶段 2 实施规划](./drafts/2026-12-21-phase2-hook-custom-query-implementation-plan.md)；独立 Review Gate Pass）。
- 已完成（2026-12-24 正式立项，2026-12-25 收口）：新定位承接 · 阶段 3（残余收敛、管理端、账号补齐、旧库迁移与交付）；方案 B 顺序 3S-A → 3S-B → 3A → 3B → 3C → 3D，3S-A、3S-B、3A、3B、3C 与 3D 全部已完成（Review Gate 复审收口），阶段 3 收口（不自动发布，首个公开发布待用户单独授权）；规划见 [阶段 3 实施规划（2026-12-24）](./drafts/2026-12-24-phase3-admin-migration-delivery-implementation-plan.md) 与 `todo.md` 阶段 3 章节。
- 已完成并归档（2026-12-26 正式立项，2026-12-30 归档）：新定位承接 · 阶段 4（页面抓取阶段 A + 仓库卫生 D）；用户决策卡 `dec_4bb70b61` 选择组合 1，不引入浏览器 sidecar/Redis、不自动发布；A1–A6、D1（domutils 定向 override，远端 #3/#4/#7 已关闭）、D3（文档侧 + Issue #31 已自动关闭）已完成；D2（Dependabot PR 同步/合并需授权）、D4（当前 Dependabot Updates 因 minimatch #11 medium 失败另行评估）、D5（发布 checklist 预演待授权）保留待裁定/阻塞；**2026-12-29 用户裁定首次发布暂缓，先准备迁移与凭据（迁移/凭据 Runbook 已准备，真实生产迁移与真实 OIDC 联调待授权）**；完整记录已归档至 [待办归档](./todo-archive.md)，当前无进行中阶段。规划见 [下一阶段规划评估](./drafts/2026-12-26-next-stage-planning-evaluation.md) 与 [页面抓取分层草案](./drafts/2026-12-25-page-fetching-fulltext-architecture.md)。AI 友好增强（原阶段 4 候选）与账号/多实例专项后置为 backlog 候选。旧 Phase 3–6 条目保留作历史迁移对照，其已承接/未排期项以新定位阶段与 `backlog.md` 为准。

## 3. 阶段规划

### Phase 0：基础骨架（已完成）

- [x] 初始化 Nuxt 项目与 TypeScript。
- [x] 配置 ESLint、Vitest、Husky、Commitizen。
- [x] 建立最小可运行页面与示例 API。

### Phase 1：工程基础设施（已完成）

- [x] 环境与配置：实现多环境环境变量校验 (`zod` + `consola`)。
- [x] 数据库层：引入 TypeORM，配置多数据库适配（SQLite 开发/PostgreSQL 生产/MySql 生产）。
- [x] 统一响应：建立 API 标准化 Result 包装器与全局错误处理。
- [x] 认证系统：集成 Better-Auth，提供基础 Email/Password 与扩展鉴权能力。
- [x] UI 与组件：整合 PrimeVue 4，建立基础布局与交互标准。
- [x] 后台任务骨架：Nitro Tasks + 结构化日志。
- [x] 工程结构：数据库层集中 `server/database/`、库代码 `lib/`、路由分层 `server/routes/`、`@/` 别名规范。

### 新定位承接 · 阶段 1：UI 重构与多用户基础（已完成）

- [x] **S1.0 预检与 caomei-ui 1.9.0 基座**：Node `>=22`（CI/Docker Node 24）、`caomei-ui@1.9.0` + `@lucide/vue`、Nuxt 模块与主题 token 桥接、PrimeVue 白名单共存（验收证据见 `artifacts/ui-validation/2026-12-21-s1.0-ui-validation.md`）。
- [x] **S1.1 应用壳 + 登录/注册 + 主题/i18n/a11y 基线**：根 Provider、响应式应用壳、登录/注册、三态主题、zh-CN/en-US、路由守卫与 Playwright/axe 基线（验收证据见 `artifacts/ui-validation/2026-12-21-s1.1-ui-validation.md` 与 `artifacts/ui-validation/2026-12-21-s1.1/`；Review Gate 记录见 `artifacts/review-gate/2026-12-21-s1.1-auth-shell-i18n-a11y.md`）。
- [x] **S1.2 `/feeds` 样板页**：列表/移动卡片、快速添加预览、编辑/新建抽屉、启用/刷新/删除、OPML 导入导出、Toast/Confirm（已完成，Review Gate Pass）。
- [x] **S1.3 分类/文章/首页/代理配置页重做**：categories、articles（列表/详情/批量已读）、首页工作台、proxy-configs、个人中心基础（已完成，Review Gate Pass）。
- [x] **S1.4 清理 PrimeVue 与阶段收口**：移除 PrimeVue 依赖/插件/图标类、文档同步、残留检查、全量门禁与独立复审（已完成，Review Gate Pass）。

### 新定位承接 · 阶段 2：Hook 与自定义查询承接（已完成，2026-12-22）

- 2A–2F 已完成并独立 Review Gate Pass：Hook/HookLog/CustomQuery/Resource/DailyCount 实体迁移、出站安全/队列/日志、6 类 Hook 执行器与反转触发、下载/BitTorrent 与资源服务、自定义查询 RSS/Atom/JSON 输出与公开 key 路由、页面/E2E/a11y/视觉证据；详见 `todo.md`、[阶段 2 实施规划](./drafts/2026-12-21-phase2-hook-custom-query-implementation-plan.md) 与 `artifacts/review-gate/2026-12-22-phase2-*.md`。

### 新定位承接 · 阶段 3：残余收敛 + 管理端 + 旧库迁移 + 交付（2026-12-24 正式立项并实施）

- [x] **3S-A** 阶段 2 后端残余与安全加固（已完成 2026-12-24，独立 Review Gate Pass）
- [x] **3S-B** 错误码本地化、前端/E2E 与文档收敛（已完成 2026-12-24，独立 Review Gate Pass）
- [x] **3A** admin-only 管理端与日统计（已完成 2026-12-24，独立 Review Gate Pass）
- [x] **3B** 认证/账号补齐（已完成 2026-12-24，独立 Review Gate Pass）
- [x] **3C** 旧库迁移与兼容（已完成 2026-12-24，独立 Review Gate Pass；旧库 ID 按 §7 推荐默认 A 保留，真实生产旧库迁移待人工在备份副本执行）
- [x] **3D** 交付与发布准备（已完成 2026-12-25，Review Gate 复审收口；不自动发布）
- 详见 [阶段 3 实施规划（2026-12-24）](./drafts/2026-12-24-phase3-admin-migration-delivery-implementation-plan.md) 与 `todo.md` 阶段 3 章节。

### 新定位承接 · 阶段 4：页面抓取阶段 A + 仓库卫生 D（2026-12-26 正式立项，2026-12-30 已完成归档）

- [x] **A1 纯函数 extractor**、**A2 质量评分与策略**（已完成 2026-12-26，归档见 `todo-archive.md`）
- [x] **A3 异步队列与限流**（已完成 2026-12-30，单进程内存队列/域名限流/去重合并/429 Retry-After/容量上限，归档见 `todo-archive.md`）
- [x] **A4 数据字段与迁移**（已完成 2026-12-30，Article fullTextStatus/fullTextSource/fullTextScore、SQLite/PG/MySQL 迁移与回滚、旧数据默认 skipped、列表/Hook 序列化兼容、真实 PG/MySQL 容器校验，归档见 `todo-archive.md`）
- [x] **A5 Hook 等待/回退**（已完成 2026-12-30，依赖全文 Hook 等待队列完成/超时回退 RSS 并标注 fallback/rss、非依赖 Hook 即时，归档见 `todo-archive.md`）
- [x] **A6 文档与配置**（已完成 2026-12-30 文档/配置侧，队列/Hook 等待/合规限制说明与环境变量占位，管理端诊断按需另立）
- [x] **D1 告警与依赖**（已完成 2026-12-30，定向 `htmlparser2@8>domutils` 4.1.2 override，远端 #3/#4/#7 已关闭）；**D3 机器人噪音**（已完成：文档侧触发词已修 + Issue #31 已由机器人随 `c9dec10` 自动关闭）；**D2** 跳过（Dependabot PR 同步/合并需授权，6 个 open PR）、**D4** domutils 根因已修（当前 minimatch #11 medium Updates 失败待评估）、**D5** 留待独立任务（归档详情见 `todo-archive.md`）
- 边界：不引入浏览器 sidecar/Redis、不自动发布/不触发 `workflow_dispatch`；当前无进行中阶段，后续候选见 `backlog.md`；详见 [下一阶段规划评估](./drafts/2026-12-26-next-stage-planning-evaluation.md) 与 [待办归档](./todo-archive.md)。

### 后续候选（非当前阶段）

- AI 友好增强（原阶段 4 候选）：4A 阅读页 AI 摘要/翻译入口、4B 自然语言规则草稿（预览确认、不自动保存/执行）；需用户明确选择才启动；详见 [四阶段实施方案](./drafts/2026-12-20-caomei-ui-1.9.0-four-stage-implementation-plan.md) §4.3。
- 页面抓取阶段 B/C（浏览器 sidecar/扩展适配）、账号/通信、多实例（Redis）见 `backlog.md` 与规划评估草案。

### 旧 Phase 2：RSS 核心引擎 (RSS Core & Harvesting)（历史条目；对应新定位阶段 1/2 已完成）

- [x] 数据模型：建立 `Category` (分类), `Feed` (订阅源), `Article` (文章) 模型（含 `ProxyConfig`，提交 `9d9ae70`）。
- [x] 采集系统：实现支持 HTTP 代理的 RSS 拉取与 `rss-parser` 健壮解析。
- [x] 智能去重：设计基于内容哈希或 GUID 的防重复入库机制。
- [x] 内容清理：集成 `DOMPurify` / `jsdom` 进行正文提取与 XSS 过滤。
- [x] 自动抓取全文：对齐旧版 `isFetchFullText` 能力，无需配置 CSS 查询器。
- [x] 抓取频率配置：支持按订阅源配置 cron（5 分钟 ~ 每天，对齐旧版 `RssCron`）。
- [x] 代理配置管理：`ProxyConfig` 模块与页面，供抓取与 Hook 复用（阶段 1/2 已完成）。
- [x] 任务调度：利用 Nitro Tasks 实现高可靠的后台抓取轮询。

### 旧 Phase 3：阅读与管理交互 (Reader Experience)（历史条目；见 backlog 与新定位阶段）

- [ ] 界面交互：瀑布流/无限滚动文章列表，支持多种视图（卡片/列表）。
- [ ] 增强阅读：沉浸式阅读模式，支持正文重排与 Markdown 渲染。
- [ ] 快捷操作：批量标为已读、收藏状态同步、J/K 快捷键支持。
- [ ] 导入导出：完美兼容 OPML 1.0/2.0 标准与多级分类保持。
- [ ] 自定义查询：旧版核心差异化能力，支持查询条件并将结果输出为 RSS 2.0 / Atom / JSON Feed（含 AI 总结注入正文）。

### Phase 4：自动化 Hook 引擎 (Automation & Webhooks)

- [ ] 规则引擎：支持逻辑组合触发条件（如：标题包含、作者匹配、分类筛选）与排除规则。
- [ ] Webhook Hook：支持自定义 Payload 模板与 Header，覆盖全部 HTTP 方法。
- [ ] Notification Hook：对齐旧版 push-all-in-one 渠道（Server 酱、自定义邮件、钉钉机器人、企业微信机器人）。
- [ ] 正则替换 Hook：对齐旧版 `regular` 能力，可替换正文内容与链接为代理地址。
- [ ] 反转触发：对齐旧版 `reverseTriggerHooks`，RSS 源出错时触发 Hook。
- [ ] 可观测性：Hook 执行生命周期追踪、重试机制（Exponential Backoff）与详细日志（对齐旧版 Webhook Log 页面）。

### Phase 5：高级扩展与 AI (Advanced & AI Integration)

- [ ] AI 增强：利用集成 AI 模型进行文章摘要、情感分析与自动标签，支持总结后推送与分类生成/翻译。
- [ ] 下载引擎：支持 MD5 过滤、后缀筛选与 BitTorrent 种子触发转发（qBittorrent、体积过滤、`mediaContent` tag）。
- [ ] 资源管理：对齐旧版 Resource 模块，管理下载文件与资源。
- [ ] 日统计：对齐旧版 Daily Count，记录每日抓取与 Hook 触发统计。
- [ ] 系统管理：对齐旧版 System / User 管理（管理员），提供系统信息、用户管理。
- [ ] 第三方登录：对齐旧版 Auth0 / 草梅 Auth（OIDC）一键登录。
- [ ] 缓存：对齐旧版 Redis 缓存（CacheService）。
- [ ] 多租户：完善用户隔离机制与 API Key 管理。

### Phase 6：发布与交付 (Release & Delivery)

- [ ] Docker 与 `docker-compose` 完整验证。
- [ ] CI/CD 质量门禁（Lint/Typecheck/Test）。
- [ ] 文档站与使用手册完善。
- [ ] 首个公开可用版本发布。

## 4. 里程碑定义

> 新定位阶段里程碑（2026-12-24 对齐；旧 Phase 2~6 的 M2–M4 定义仅作历史对照，已由下口径取代）。

- **M1**：完成 Phase 1，形成稳定开发骨架。（✅ 已达成 2026-08）
- **M2**：完成新定位阶段 1 与阶段 2（UI/多用户基础 + Hook/自定义查询承接）。（✅ 已达成 2026-12-21 / 2026-12-22）
- **M3**：完成新定位阶段 3（残余收敛、管理端、账号补齐、旧库迁移与交付），形成可承接旧版的发布候选。（✅ 已完成 2026-12-25 收口）
- **M4**：完成阶段 4（页面抓取阶段 A + 仓库卫生 D，已于 2026-12-30 归档）与后续发布准备/可选 AI 友好增强，达到生产可部署标准。（阶段 4 已完成归档；发布准备/AI 友好增强后置为后续候选，未开始）

## 5. 风险与依赖

- 旧版能力迁移范围广，需以 [迁移方案](./migration.md) 逐项核对，分阶段确保可回归。
- 旧版 Hook 配置、自定义查询 DSL、OPML 格式等需保持兼容，避免用户数据与配置丢失。
- 第三方服务（AI、Webhook、BitTorrent、push-all-in-one）稳定性与安全性需要专门治理。
- 数据模型演进需兼顾 SQLite 与 MySQL/Postgres 的兼容策略。

## 6. 相关文档

- [当前待办](./todo.md)：当前迭代任务
- [积压待办](./backlog.md)：未进入当前迭代的待办池
- [待办归档](./todo-archive.md)：历史归档
