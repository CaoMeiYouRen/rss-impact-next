# RSS Impact Next 当前待办

> 说明：本文件仅保留当前迭代（下一阶段）任务。已完成阶段请迁移到 `todo-archive.md`。
> 本阶段对应 [迁移方案](./migration.md) 的 Phase 2 功能矩阵条目。

> **下一阶段规划指针（未立项执行）**：阶段 2（Hook 与自定义查询承接）的具体实施规划草案已归档并同步积压池：[阶段 2 实施规划（草案，2026-12-21）](./drafts/2026-12-21-phase2-hook-custom-query-implementation-plan.md)。阶段 2 当前仍为“待启动”，尚未登记正式执行任务；待用户确认草案与待确认项后再另开实施任务。

## 新定位承接 · 阶段 1（2026-12-21 用户确认按方案推进）

> 用户 2026-12-21 确认按 4 项决策推荐与四阶段方案推进；4 项决策细化与 S1.0/S1.1 实施就绪计划见 [决策细化与实施就绪计划（草案）](./drafts/2026-12-21-decision-options-and-s1-implementation-ready-plan.md)，总体切片见 [四阶段实施方案（草案）](./drafts/2026-12-20-caomei-ui-1.9.0-four-stage-implementation-plan.md) 与 [积压池新定位条目](./backlog.md#新定位承接-四阶段实施方案-用户-2026-12-20-已采纳方向-具体方案待确认)。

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