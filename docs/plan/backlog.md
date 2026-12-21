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
> 状态：**阶段 1 已完成**：S1.0 基座与 S1.1 应用壳/登录/注册/主题/i18n/a11y 基线已完成（证据见 `artifacts/ui-validation/2026-12-21-s1.0-ui-validation.md`、`artifacts/ui-validation/2026-12-21-s1.1-ui-validation.md`；Review Gate 记录见 `artifacts/review-gate/2026-12-21-s1.1-auth-shell-i18n-a11y.md`）；S1.2–S1.4 已完成（业务页重做与 PrimeVue 移除，证据见 `artifacts/ui-validation/2026-12-21-s1.4-ui-validation.md`；独立 Review Gate Pass 记录见 `artifacts/review-gate/2026-12-21-s1.2-s1.4-phase1-closeout.md`）；**阶段 2 已于 2026-12-22 正式立项并开始实施（2A–2F 进入 `todo.md`，用户已确认规划及 §8 全部裁定）**；阶段 3–4 尚未启动。
> 方案文档：[决策细化与 S1.0/S1.1 实施就绪计划（2026-12-21）](./drafts/2026-12-21-decision-options-and-s1-implementation-ready-plan.md)、[四阶段实施方案（草案）](./drafts/2026-12-20-caomei-ui-1.9.0-four-stage-implementation-plan.md)、[UI/UX 与 caomei-ui 迁移方案（草案）](../design/drafts/2026-12-20-ui-experience-redesign.md)、[新定位规划候选（方向已采纳）](./drafts/2026-12-20-repositioning-next-phase-candidates.md)。
> 以下条目按 4 阶段顺序保留；阶段 1 按切片进入 `todo.md`，旧 Phase 3~6 条目由后续确认决定归档/重排。

- [ ] **阶段 1：caomei-ui 1.9.0 接入 + UI/UX 基线 + 现有 RSS 核心重做**（估算 15–22 人日）
  - 进度：S1.0（完成）→ S1.1 应用壳/登录/注册/主题/i18n/a11y（完成）→ S1.2 `/feeds` 样板页、S1.3 分类/文章/首页/代理/个人页、S1.4 移除 PrimeVue/文档/收口（已完成，独立 Review Gate Pass，记录见 `artifacts/review-gate/2026-12-21-s1.2-s1.4-phase1-closeout.md`）。
  - 前置：已确认方案与决策（i18n zh-CN/en-US、admin 边界、旧库迁移、AI 范围）；Node >=22 与 CI Node 24 已对齐（Docker 基座已钉 Node 24 + Alpine 3.23，但既有 `scripts/minify-docker.mjs` 缺失仍需在阶段 3 前单独修复）。
  - 验收：见实施方案 §3 与 S1.0–S1.4 验收标准；S1.1 起 Playwright + axe 基线已落地，独立 Review Gate 按切片执行。
  - 风险/放弃：见实施方案 §3.9；caomei-ui 阻塞可按切片暂停回退，不引入第二套长期 UI 库。
- [ ] **阶段 2：Hook 与自定义查询承接**（估算 20–32 人日，2026-12-22 正式立项/进行中）
  - 状态：进行中（已进入 `todo.md` 2A–2F 当前迭代；2A 数据模型/迁移/共享校验已完成并通过独立 Review Gate Pass，记录见 `artifacts/review-gate/2026-12-22-phase2-2a-hook-model-schema.md`；2B–2F 待实施）；规划依据见 [阶段 2 实施规划（2026-12-21）](./drafts/2026-12-21-phase2-hook-custom-query-implementation-plan.md)，用户已确认规划及 §8 全部裁定（裁定记录见 `todo.md` 阶段 2 章节）。
  - 切片：2A 实体/迁移/共享校验 → 2B 出站安全/队列/日志/触发挂点 → 2C 通知/Webhook/正则/AI + 反转触发 → 2D 下载/BitTorrent/资源 → 2E 自定义查询输出（RSS/Atom/JSON + key 兼容）→ 2F 页面（hooks/custom-queries/resources/hook-logs）/i18n/E2E。
  - 前置：阶段 1 设计系统/i18n/表单模式；旧版 Hook/CustomQuery 字段语义；依赖安全评估；Docker `scripts/minify-docker.mjs` 修复不作为阶段 2 前置（可延后至阶段 3D 前/适合时处理）。
  - 验收：旧版核心能力对等、配置校验/SSRF/日志脱敏/用户隔离测试、页面浏览器验证与 Review Gate；推送前须经用户确认并完成安全审计、UI 审计与秘密数据检查。
- [ ] **阶段 3：管理端 + 旧库迁移 + 交付**（估算 12–20 人日）
  - 切片：3A admin-only 用户/系统/日统计 → 3B OIDC/账号补齐 → 3C 旧库迁移 CLI/dry-run/兼容 URL/环境变量 → 3D Docker/CI/文档/首个发布。
  - 前置：阶段 1/2 实体与页面；旧库样本；决策点（迁移/URL/API、admin/demo）确认。
  - 验收：非管理员不可访问管理端；迁移 dry-run/样本验证与回滚；旧 CustomQuery URL 兼容；单 Docker 应用可用。
- [ ] **阶段 4：AI 友好增强（可选，后置）**（估算 5–10 人日）
  - 候选：4A 阅读页摘要/翻译入口；4B 自然语言规则草稿（预览确认、不自动保存/执行）；旧 AI Hook 已在阶段 2 承接；不做工作流/Agent 套件。
  - 前置：阶段 2 AI 配置/调用封装；用户明确选择才启动。

## Phase 3 阅读与管理交互 (Reader Experience)

> 来源：[路线图 Phase 3](./roadmap.md#phase-3阅读与管理交互-reader-experience)、[迁移方案 §4 功能迁移矩阵](./migration.md#4-功能迁移矩阵)

- [ ] 界面交互：瀑布流/无限滚动文章列表，支持多种视图（卡片/列表）。
- [ ] 增强阅读：沉浸式阅读模式，支持正文重排与 Markdown 渲染。
- [ ] 快捷操作：批量标为已读、收藏状态同步、J/K 快捷键支持。
- [ ] 导入导出：完美兼容 OPML 1.0/2.0 标准与多级分类保持。
- [ ] 自定义查询：旧版核心差异化能力，支持查询条件并将结果输出为 RSS 2.0 / Atom / JSON Feed（含 AI 总结注入正文）。

> 对应迁移条目：阅读体验（列表视图、批量已读、收藏）、OPML 1.0/2.0 导入导出（含多级分类）、自定义查询 → RSS/Atom/JSON 输出、`Category`/`Feed` 多对多关联 `custom_query`。

## Phase 4 自动化 Hook 引擎 (Automation & Webhooks)

> 来源：[路线图 Phase 4](./roadmap.md#phase-4自动化-hook-引擎-automation--webhooks)、[迁移方案 §4 功能迁移矩阵](./migration.md#4-功能迁移矩阵)

- [ ] 规则引擎：支持逻辑组合触发条件（如：标题包含、作者匹配、分类筛选）与排除规则。
- [ ] Webhook Hook：支持自定义 Payload 模板与 Header，覆盖全部 HTTP 方法。
- [ ] Notification Hook：对齐旧版 push-all-in-one 渠道（Server 酱、自定义邮件、钉钉机器人、企业微信机器人）。
- [ ] 正则替换 Hook：对齐旧版 `regular` 能力，可替换正文内容与链接为代理地址。
- [ ] 反转触发：对齐旧版 `reverseTriggerHooks`，RSS 源出错时触发 Hook。
- [ ] 可观测性：Hook 执行生命周期追踪、重试机制（Exponential Backoff）与详细日志（对齐旧版 Webhook Log 页面）。

> 对应迁移条目：Hook 规则引擎（触发条件 + 排除规则）、Webhook Hook、Notification Hook（push-all-in-one）、正则替换 Hook、反转触发（`reverseTriggerHooks`）、Hook 执行日志与重试（`HookLog`、`hook_log_articles` 连接表）。

## Phase 5 高级扩展与 AI (Advanced & AI Integration)

> 来源：[路线图 Phase 5](./roadmap.md#phase-5高级扩展与-ai-advanced--ai-integration)、[迁移方案 §4 功能迁移矩阵](./migration.md#4-功能迁移矩阵)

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

> 来源：[路线图 Phase 6](./roadmap.md#phase-6发布与交付-release--delivery)、[迁移方案 §4 功能迁移矩阵](./migration.md#4-功能迁移矩阵)

- [ ] Docker 与 `docker-compose` 完整验证。
- [ ] CI/CD 质量门禁（Lint/Typecheck/Test）。
- [ ] 文档站与使用手册完善。
- [ ] 首个公开可用版本发布。

> 对应迁移条目：Docker 部署与 CI/CD 质量门禁。

## 延期事项（无阶段归属）

_当前无。迭代过程中被延期的具体事项记录于此，每条注明来源背景。_
