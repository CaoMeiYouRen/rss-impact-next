# RSS Impact Next 新定位下的下一阶段规划候选（2026-12-20）

> **状态：方向已由用户采纳（2026-12-20），具体实施方案待确认，未立项执行。** 用户已采纳本文件提出的 4 阶段顺序与范围，以及“第一步先引入 caomei-ui 1.9.0，再逐步推进 UI 重构”的方向；更细的切片方案见 [四阶段实施方案（草案）](./2026-12-20-caomei-ui-1.9.0-four-stage-implementation-plan.md)。在具体方案确认前，不写入可执行实施任务（仅在 `todo.md` 登记前置确认项）、不分配阶段编号、不修改 `roadmap.md` 现行阶段状态、不改动运行代码。经确认后再按 [规划规范](../../standards/planning.md) 登记阶段并同步 `todo.md` / `roadmap.md` / `.session/`。
>
> **背景**：用户 2026-12-20 明确新定位——`rss-impact-next` 主要目的是承接 `rss-impact-server` / `rss-impact-web`，做成完整全站项目，不再定位为与其他 RSS 项目竞争；重点转向现有能力的现代化承接，并优化终端用户体验、移动端、国际化、暗色模式、无障碍、仅管理员可见的管理端及 AI 友好体验。
>
> **关联文档**：[四阶段实施方案（草案）](./2026-12-20-caomei-ui-1.9.0-four-stage-implementation-plan.md)、[UI/UX 与 caomei-ui 迁移方案（草案）](../../design/drafts/2026-12-20-ui-experience-redesign.md)、[路线图](../roadmap.md)、[迁移方案](../migration.md)、[当前待办](../todo.md)、[积压待办](../backlog.md)、[数据库设计](../../design/database.md)、[认证设计](../../design/authentication.md)、[UI 框架设计](../../design/ui-framework.md)。

## 0. 结论摘要

- **定位收敛**：next 作为 `rss-impact-server` + `rss-impact-web` 的下一代一体化承接版本（Nuxt 4 全栈、单应用部署）；功能清单以旧版存量能力为边界，**不做通用 RSS 竞品、不重建 AI/工作流套件、不堆叠新品类功能**。
- **现状底座可用但远未完成**：next 已有 Nuxt 4 / TypeORM 多引擎 / Better-Auth / RSS 抓取解析与定时任务 / Feed、Category、Article、ProxyConfig API 与 3 个基础 CRUD 页面；但旧版核心的 Hook 引擎、自定义查询、资源/日志/日统计、管理端页面、OPML 导入导出、OIDC、用户管理等都尚未迁移；当前前端仍是 PrimeVue 骨架，且存在组件未注册与图标依赖缺失风险。
- **推荐分期**：
  1. **阶段 1（UI/UX 基线 + 现有 RSS 核心重做）**：先接入 `caomei-ui@1.9.0`，再逐步重做 UI（删除 PrimeVue），建设 i18n / 暗色 / 移动端 / a11y 基线、登录注册与应用壳，重做订阅/分类/文章与 OPML、阅读体验；**推荐最先做**。
  2. **阶段 2（Hook 与自定义查询承接）**：补 Hook/HookLog/CustomQuery/Resource/DailyCount 数据模型与执行引擎，承接旧版 6 类 Hook、过滤器/排除规则、反转触发、自定义查询 RSS/Atom/JSON 输出与对应页面；推荐在阶段 1 设计系统稳定后推进。
  3. **阶段 3（管理端与旧版迁移交付）**：admin-only 用户/系统/日统计页面、旧数据库迁移 CLI（含 dry-run/回滚/兼容 URL）、旧路由与环境变量映射、Docker/CI/文档与首个可用发布。
  4. **阶段 4（AI 友好体验，可选）**：在阶段 2 恢复旧 AI Hook 能力的基础上，按价值评估引入“自然语言生成过滤/规则草稿”“阅读页摘要/翻译入口”等辅助能力；不纳入工作流编排或自主 Agent 套件。
- **PrimeVue → caomei-ui**：因为现有 UI 只有 3 个 CRUD 页 + 基础布局，且当前页面本来就存在未注册组件/无 `primeicons` 的隐患，**建议在阶段 1 先接入 `caomei-ui@1.9.0`，按页面白名单逐步替换，阶段 1 收口时移除 PrimeVue**（详见四阶段实施方案）；详细映射、1.9.0 适配要点与组件覆盖见 [UI/UX 与 caomei-ui 迁移方案（草案）](../../design/drafts/2026-12-20-ui-experience-redesign.md)。
- **建议第一步**：先批准阶段 1，并以 **登录页 + 应用壳 + `/feeds` 订阅管理样板页** 作为首个垂直切片（同时验证 caomei-ui、i18n、暗色、移动端、a11y 与 CRUD 体验），再把同一套组件/交互模式复制到分类、文章及其他页面。

## 1. 当前状态取证（2026-12-20）

### 1.1 本仓库现状

| 项 | 事实 | 证据 |
| :--- | :--- | :--- |
| Git 状态 | **调研时基线**：`master` @ `60c4278`（2026-08-18 21:08:48 +0800），工作区干净；距 2026-12-20 约 124 天无新提交（当前方案基线 `731e888` 见四阶段实施方案 §1.1） | `git log -1`、`git status`（本次调研只读核对） |
| 技术栈 | Nuxt 4.3.1 + Vue 3.5 + TypeScript + Nitro；TypeORM 1.1（SQLite/MySQL/Postgres）；Better-Auth 1.5；Zod 4；Vitest；无 `@nuxtjs/i18n`、无 `caomei-ui`、无 `@lucide/vue`、无 Playwright | `package.json`、`nuxt.config.ts` |
| 代码规模 | 非测试源码约 5,724 行、测试约 2,019 行 / 11 个 `*.test.ts`（口径：`git ls-files` 过滤 `.test.ts` 后对 `lib/`、`server/`、`pages/`、`components/`、`layouts/`、`plugins/`、`composables/`、`utils/` 统计 `wc -l`）；25 个 API 路由文件（含示例 `server/api/test.ts`，统计口径 `server/api/**/*.ts` 排除 `*.test.ts`）；页面 5 个（`pages/*.vue`：feeds 447、articles 480、categories 233、index 209、about 5） | `git ls-files`、`wc -l`、`server/api/**` |
| 已实现能力 | 实体与迁移（User/Session/Account/Category/Feed/Article/ProxyConfig）；RSS 拉取/解析/去重/全文/代理/重试；`rss-fetch` 定时任务；Feeds/Categories/Articles/ProxyConfigs/Health API；Better-Auth 基础认证；3 个 PrimeVue CRUD 页面 | `server/`、`lib/rss/`、`pages/`、`docs/plan/todo.md` |
| 未实现能力 | Hook 引擎与 6 类 Hook、自定义查询→RSS/Atom/JSON、OPML 导入导出、ProxyConfig 页面、Resource、Hook/Webhook 日志、DailyCount、用户/系统管理页面、OIDC/Auth0、Redis 缓存、下载/BitTorrent/AI Hook、登录/注册/个人中心页面、应用壳管理端路由与权限 UI | `docs/plan/roadmap.md`、`docs/plan/migration.md` §4、`docs/plan/backlog.md` |
| 前端隐患 | PrimeVue 4.5.4 已声明，但 `plugins/primevue.ts` 仅注册 Button/Card/ConfirmDialog/Tag/Toast/Tooltip；`DataTable/Column/Dialog/Select/InputText/Textarea/InputSwitch/ProgressSpinner/Paginator` 未注册且未配置自动导入；未声明 `primeicons`；`@primevue/auto-import-resolver` 闲置 | `plugins/primevue.ts`、`.nuxt/components.d.ts`、`package.json` |
| 文档现状 | 调研时 `docs/design/ui-framework.md` 仍以 PrimeVue 为技术选型；`roadmap.md` 以旧版全量迁移为主线但未包含新定位的 UI/i18n/移动端/a11y/管理端体验目标；`docs/plan/` 当时尚无 `drafts/` 目录（2026-12-20 已新增草案） | `docs/plan/`、`docs/design/` |

### 1.2 旧版资产现状（只读核对）

| 仓库 | 事实 | 证据 |
| :--- | :--- | :--- |
| `rss-impact-server` | v1.19.11；195 stars；2026-12-18/19 仍有依赖/CI 更新；NestJS + TypeORM + Swagger + TypeORM ACL-CRUD；模块覆盖 feed/category/article/hook/custom-query/webhook-log/daily-count/proxy-config/resource/system/user/auth/OIDC；运行依赖含 `push-all-in-one`、`@cao-mei-you-ren/qbittorrent`、`openai`、`opml`、`feedsmith`、`parse-torrent`、`feed` 等 | 本地仓库 `/root/projects/rss-impact-server`、`package.json`、`docs/functionality-analysis.md`、`src/controllers/**` |
| `rss-impact-web` | Vue 3 + TypeScript + Element Plus + Avue + Pinia；页面 18 个（`src/views/**/*.vue` 计数）：登录/注册/个人中心、订阅/分类/文章/Hook/自定义查询/代理/资源/日志、admin 用户/系统/日统计、首页/文档/关于/404；通用 `CrudList`/`CrudForm` 基于 Avue 配置生成 | 本地仓库 `/root/projects/rss-impact-web`、`src/router/index.ts`、`docs/functionality-analysis-web.md` |
| 旧版核心数据模型 | User（`username`、`email`、`roles[]`、`accessToken`、`auth0Id`）、Category、Feed、Article、Hook（`type` + 6 类 `config` JSON + `filter`/`filterout` + `isReversed` + `feeds` 多对多）、WebhookLog、CustomQuery（`scope`/`format`/`key`/AI 开关 + `filter`/`filterout`）、ProxyConfig、Resource、DailyCount；主键为自增数字 | `rss-impact-server/src/db/models/*.entity.ts`、`src/models/*.ts` |
| 旧版权限 | 角色 `user` / `admin` / `demo`；普通用户仅能访问自己的数据；`admin` 可越权访问全部数据与 `/admin` 页面；`@UseAdmin()` 保护 user 管理、system 管理 | `src/constant/role.ts`、`src/utils/check.ts`、`src/controllers/{user,system}/*`、`rss-impact-web/src/router/index.ts` |

## 2. 新定位与边界（候选，待用户确认）

### 2.1 目标用户

- **主要用户**：现有 `rss-impact-server` / `rss-impact-web` 的自托管用户与需要从旧版迁移的个人/小团队用户（尤其中文用户：RSSHub、qBittorrent、Server 酱、钉钉/企业微信等既有 Hook 渠道）。
- **次要用户**：首次选择自托管 RSS + Hook 工具的个人用户；希望一个应用内完成“订阅 → 阅读 → 自动化处理”而非组合多套服务的用户。
- **非目标用户**：追求通用 AI RSS 阅读器（与 Folo/Feedly/Inoreader 对比）的大众用户、需要通用工作流编排/多租户 SaaS/企业协作的团队。

### 2.2 与 `rss-impact-server` / `rss-impact-web` 的承接关系

| 维度 | 承接方式（候选） |
| :--- | :--- |
| 产品形态 | 两个旧仓库 → 一个 Nuxt 4 全栈应用（前端页面 + Nitro API + 后台任务 + 数据库同一仓库），单 Docker 服务部署；旧仓库在 next 达到功能对等前继续维护，不做强制下线 |
| 功能继承 | 以旧版全部后端模块 + 旧版 18 个页面为功能清单：Feed/Category/Article CRUD、Hook（notification/webhook/download/bitTorrent/aiSummary/regular）、过滤/排除规则、反转触发、CustomQuery（RSS 2.0/Atom/JSON Feed + key 访问）、ProxyConfig、Resource、WebhookLog、DailyCount、System、User、Auth（含 OIDC/Auth0）；旧版“快速添加 + OPML 导入导出 + 默认未分类”保留 |
| 数据兼容/迁移 | 推荐**离线迁移 CLI**从旧库（SQLite/MySQL/Postgres）读取并写入新库（新建库，非原位改造）：映射自增 ID → 新版 ID、用户与角色/密码/第三方账号、关联表、Hook/CustomQuery JSON 配置与过滤规则、Resource 文件路径、历史日志/统计；保留旧 `CustomQuery.key` 与访问 URL 可继续被外部阅读器订阅；提供 dry-run 报告、备份与回滚指引；旧实例保留为只读回退 |
| 认证与权限 | 延续 Better-Auth 会话体系；迁移旧用户（`username` → `name`、`email` 保持登录标识、角色映射、OIDC 身份映射到 `account`）；旧 `accessToken` 若仍需 API 访问则在后续阶段兼容或提供重新生成；旧 `demo` 角色/账号是否保留待决策 |
| 部署与配置 | 单应用 Docker + 持久化数据卷（SQLite/数据库 + `RESOURCE_DOWNLOAD_PATH`）；提供旧环境变量到新变量映射（`PORT`、`BASE_URL`→`BETTER_AUTH_URL`、`SESSION_SECRET`→`BETTER_AUTH_SECRET`、旧 `DATABASE_*`→新 `DB_*` 等，详见阶段 3）；旧 UI 路由保留重定向/别名；`/api/custom-query/rss/:id?key=` 作为外部契约保留 |
| 发布与回退 | next 首个版本通过迁移验证后再建议切换；迁移失败/字段无法映射时保留旧版继续运行，不静默丢失任何旧配置 |

### 2.3 明确不做什么

- **不做通用 RSS 阅读/聚合竞争**：不新增通用内容发现、推荐算法、公共 RSSHub 实例、社交信息流等与承接无关的能力。
- **不重建 AI/工作流套件**：不实现通用工作流编排器、通用 Agent/插件市场、与 n8n/Dify/Coze 对标的能力；AI 只承接旧版已有 Hook/查询能力，并仅评估少量“AI 友好”辅助项（阶段 4，可裁剪）。
- **不新增非继承型巨型模块**：不引入浏览器扩展、原生移动 App、团队协作/多租户 SaaS、企业级 RBAC/SSO 协议矩阵等；除非旧版已有或用户另立需求。
- **不改变旧版核心语义**：保持旧版 Hook 类型、过滤/排除规则语义、反转触发、CustomQuery 输出格式与 key 访问方式；重构只改善实现与体验，不借机改业务规则。
- **不做无边界重写**：旧版可迁移的领域逻辑优先复用/移植，不在 next 重造另一套；旧前端 Avue 页面仅作字段/流程参考，不要求逐像素复刻旧视觉。
- **不默认改变旧版外部契约**：旧 CustomQuery RSS URL、已有数据与配置在迁移后必须可验证；是否兼容旧 REST 路径见决策点 2。

## 3. 功能与体验范围（摘要，详见 UI 草案）

> 详细页面地图、组件映射与设计规则见 [UI/UX 与 caomei-ui 迁移方案（草案）](../../design/drafts/2026-12-20-ui-experience-redesign.md)，本节只列主规划约束。

### 3.1 用户端页面与流程

| 方向 | 范围（候选） |
| :--- | :--- |
| 认证与账户 | 登录、注册、个人中心（资料/密码/API Token/OIDC 入口预留）；`/login`、`/register`、`/personal`；未登录访问受保护页跳转登录并回跳 |
| 阅读与文章 | 文章列表（卡片/列表视图、筛选：订阅源/分类/状态/关键词/已读未读、批量已读/未读、删除、分页或无限滚动）、文章详情/阅读抽屉或页面（正文安全渲染、元信息、原文链接、快捷标记已读、移动端可读排版） |
| 订阅与分类 CRUD | 订阅管理：快速添加（Url 预览解析标题/图标）、完整新建/编辑抽屉、启用/停用、手动刷新、错误状态提示、删除确认、按分类筛选、Hook/自定义查询关联；OPML 导入（上传/预览/结果报告）与导出；分类管理：新建/编辑/删除/查看订阅数 |
| Hook 与自动化 | Hook 列表（类型标识、启用/反转触发状态、关联订阅）、按类型分支的结构化编辑表单（6 类 Hook）、过滤/排除规则的可读编辑（支持正则说明与示例）、执行测试/预览（候选，需评估）、Webhook/通知日志筛选与详情 |
| 自定义查询 | 查询列表、生成 URL/复制、scope（全部/分类/订阅）、过滤/排除条件、输出格式（RSS 2.0/Atom/JSON）、AI 总结开关、访问 key 展示/提示 |
| 配置与资源 | ProxyConfig 页面（已有 API）、Resource 资源列表（筛选/预览/删除）、个人设置；首页改为用户工作台（未读/最近文章/快捷入口），不是健康检查页 |
| 管理端（仅管理员） | `/admin/users`（用户 CRUD、角色、禁用/重置密码等，沿用旧能力并改善体验）、`/admin/system`（数据库/OS 信息、SQLite vacuum、禁用空订阅等危险操作需确认）、`/admin/daily-count`（日统计表格/图表与重新统计）；非管理员导航不可见、路由与服务端均拒绝 |
| 基础体验 | 暗色（light/dark/system、无 FOUC）、中文/英文 i18n、移动端（390/768/桌面）、无障碍（WCAG 2.1 AA 基线）、空/加载/错误三态、确认弹窗、Toast、键盘可达 |

### 3.2 方向要求摘要

- **UI 友好/CRUD 编辑体验**：告别 Avue 式“配置生成表单”的僵硬感，改为面向任务的结构化表单/抽屉/向导；即时校验、字段说明、危险操作二次确认、保存中/禁用、失败重试；不默认暴露原始 JSON（高级模式可选）。
- **caomei-ui 全面迁移**：按 [UI 草案](../../design/drafts/2026-12-20-ui-experience-redesign.md) 与 [四阶段实施方案](../../plan/drafts/2026-12-20-caomei-ui-1.9.0-four-stage-implementation-plan.md) 在阶段 1 接入 `caomei-ui@1.9.0`（精确锁定），按页面白名单替换现有 PrimeVue 并在阶段 1 收口时卸载；遵守 1.9.0 迁移文档与下游 1.8.0 适配经验（Select 空值哨兵、Dialog 宽度 token/最大化、浮层自动层级与 `--caomei-z-global`、FormItem 间距、Toast/Confirm Provider、Select required、`registerLocale` 等）。
- **移动端优先适配**：所有核心用户流程在 390px 窄屏可用；表格在 ≤768px 退化为卡片列表；抽屉/底部操作/触摸目标 ≥44px；避免横向溢出与 hover-only 交互。
- **i18n**：接入 `@nuxtjs/i18n`（10.x 代际，与 momei/caomei-auth 同栈）；首发 `zh-CN`（默认）+ `en-US`；按模块拆分 JSON 词条，`CaomeiConfigProvider` + `plugins/caomei-locale.ts` 同步组件内建文案；禁止新增硬编码界面文案；API 错误码/校验信息国际化后续阶段补齐。
- **暗色模式**：三态（浅色/深色/跟随系统），SSR 安全持久化、避免首屏闪烁；统一使用 `--caomei-*` 语义 token 与项目 token 桥接；浅/深对比度都纳入验证。
- **无障碍 a11y**：目标 WCAG 2.1 AA：语义地标/标题层级、跳转主内容、键盘与焦点管理、图标按钮可访问名、表单 label/错误关联、Toast/对话框焦点与 Esc、状态不只靠颜色、对比度与 reduced-motion；实现阶段补 Playwright/axe 与人工检查清单。
- **仅管理员管理端**：旧版 `/admin/user`、`/admin/system`、`/admin/daily-count` 能力保留但只对管理员可见/可访问；路由中间件 + 服务端 `requireAdmin` 双层保护；危险操作确认并记录；管理页面同样适配移动端与 i18n。
- **AI 友好功能**：旧版 AI Hook（`aiSummary`：摘要/生成分类，配置 OpenAI 兼容 endpoint/key/model/prompt 等）与 CustomQuery/Notification 的 AI 总结开关属于**功能承接必选项**；新增 AI 辅助（自然语言生成规则草稿、阅读页翻译/摘要快捷入口、AI/Agent 友好的 JSON Feed/API 说明）仅作为阶段 4 候选按评分取舍，不改变“不做 AI/工作流套件”的边界。

## 4. 差距分析与技术方案

### 4.1 可复用资产与缺口矩阵

| 模块 | 现有 next 可复用 | 缺口 / 需要重构 | 旧版可复用来源（移植/参考） |
| :--- | :--- | :--- | :--- |
| 工程与数据层 | Nuxt 4 / TypeScript / ESLint / Vitest / TypeORM 多引擎 / 迁移基础设施 / 雪花 ID / 统一响应 / Zod 校验 / Better-Auth | Node `engines` 仍为 `>=20`（caomei-ui 1.9.0 要求 `>=22`）；无 i18n/Playwright/视觉回归/文档门禁脚本；PrimeVue 依赖需清理 | 旧版 `app.config.ts`、多数据库配置、健康检查、限流/安全修复文档 |
| 认证与用户 | Better-Auth Email/Password、User.role（admin/user）、`requireAuth`/`requireAdmin`、Account 表 | 缺少登录/注册/个人中心/管理用户页面；旧 `username`/`roles[]`/`accessToken`/`auth0Id`/`demo` 兼容策略待定；OIDC/Auth0 未接；无路由 middleware/admin 导航 | `rss-impact-server/src/controllers/auth`、`services/auth`、`services/oidc`、`docs/oidc-compatibility.md`、`src/controllers/user` |
| RSS 采集/阅读 | `lib/rss/`（fetch/parse/fulltext/sanitize/retry/proxy）、`feed-fetch.service`、`feed-scheduler.service`、`rss-fetch` 任务、Feeds/Categories/Articles API 与 e2e | 缺快速添加预览、OPML 导入导出、阅读页/视图、文章批量操作完善、分类/订阅关联展示、抓取错误重试边界与 hooks 触发 | 旧版 `services/tasks/tasks.service.ts`、`utils/rss-helper.ts`、`controllers/feed`（OPML/quickCreate） |
| Hook 引擎 | 当前仅存在实体注释占位，无 Hook 实体/服务 | 新增 Hook/HookLog 实体与迁移、6 类配置校验（Zod 替代 class-validator）、filter/filterout 语义、执行队列/并发/超时/重试、反向触发、日志与保留策略、页面与编辑体验 | 旧版 `db/models/hook.entity.ts`、`models/*-config.ts`、`filter*.dto.ts`、`tasks.service.ts` 的 `triggerHooks/webhook/notification/download/bitTorrent/aiHook/regularHook` |
| 自定义查询 | 无 | CustomQuery 实体与多对多关联、filter 查询构建、RSS 2.0/Atom/JSON Feed 输出、key 访问 URL、缓存策略、页面与 URL 兼容 | 旧版 `custom-query.entity.ts`、`controllers/custom-query`、`views/{rss,atom,json}.ts`、`utils/rss-helper` |
| 代理/资源/日志/统计 | ProxyConfig API 已有，无页面 | ProxyConfig 页面；Resource 实体/文件管理/清理任务/页面；WebhookLog/HookLog 实体/查询页面；DailyCount 实体/统计任务/管理员页面 | 旧版 `proxy-config`、`resource`、`webhook-log`、`daily-count` 与 `tasks.service` 清理/统计逻辑 |
| 管理端 | `requireAdmin` 已有，无页面/UI 权限 | 用户管理、系统信息/危险操作、日统计页面；仅管理员可见导航与路由；管理端 UX/移动端/i18n/a11y | 旧版 `controllers/system`、`controllers/user`、`rss-impact-web/src/views/admin/*` |
| 前端体验 | 基础布局、主题 composable、3 个 CRUD 页（需重做） | 全站重新设计信息架构与页面；caomei-ui 1.9.0 迁移；i18n；三态主题；移动端；a11y；错误/空/加载态；测试基线 | 旧版页面清单/字段需求；`momei` / `caomei-auth` / `dependfix` 的 caomei-ui 1.8.0 接入经验（本地仓库只读参考）与 caomei-ui 1.9.0 迁移文档 |
| 迁移与交付 | Dockerfile、docker-compose（尚待验证）、release workflow 骨架 | 旧库迁移 CLI、ID/关系/配置映射、旧 URL/环境变量兼容、Docker/Compose 验证、CI 质量门、文档/使用手册、首个发布 | 旧版 `docs/deploy.md`、`docs/usage.md`、数据库/部署配置 |

### 4.2 技术架构与模块边界（候选）

- **全栈分层**：保持 Nuxt 4 单仓库；页面只通过 `server/api/**` 访问服务端；服务端按领域拆 `server/services/{rss,hook,custom-query,resource,admin,migration}`，禁止页面直接耦合 TypeORM/实体。
- **数据模型新增（按 [数据库设计](../../design/database.md) 与旧版字段）**：
  - `Hook`（`name`、`type`、`config` JSON、`filter`、`filterout`、`isReversed`、`proxyConfigId`、`feeds` 多对多）；
  - `HookLog`（替代旧 `WebhookLog`，保留 type/status/statusCode/statusText/data/headers/feedId/hookId/articles 关系，补充 retryCount/时间字段；考虑日志脱敏与截断）；
  - `CustomQuery`（`name`、`scope`、`categories`/`feeds` 多对多、`format`、`useAiSummary`、`appendAiSummary`、`key`、`filter`/`filterout`）；
  - `Resource`、`DailyCount`；连接表名称对齐旧版语义（`feed_hooks` / `feed_custom_queries` / `category_custom_queries` / `hook_log_articles`，具体由迁移与实体约束确定）；
  - User 兼容字段/策略：保留 Better-Auth 主模型，评估 `username` 映射到 `name`、`role` 映射、`accessToken` 兼容表/字段、OIDC `account` 映射；不破坏 Better-Auth schema。
- **认证/授权**：服务端所有业务 API 继续 `requireAuth` + 资源归属校验；管理端 API 使用 `requireAdmin`；新增页面中间件 `middleware/auth.ts`、`middleware/admin.ts`；导航按用户角色渲染；`checkAuth` 式归属检查统一封装（不能散落字符串判断）。旧的 admin 跨用户访问能力是否保留见决策细化文档 §2.3 决策 ③。
- **后台任务与 Hook 执行**：在现有 Nitro `scheduledTasks` + `feed-scheduler` 基础上增加：
  - Hook 执行队列（`p-queue` 按类型/用户并发上限，超时、指数退避、失败日志、重试）；
  - 清理任务（旧版资源/日志/文章保留天数、SQLite vacuum、禁用空订阅）；
  - 日统计任务（每日统计并支持管理员手动重算）；
  - 缓存（内存 LRU/SQLite/可选 Redis 兼容旧 CacheService，见后续决策/阶段 3）；
  - 所有外部调用（RSS、Webhook、下载、AI、代理）统一超时、SSRF 校验、错误日志脱敏。
- **迁移工具（阶段 3）**：
  - 脚本读取旧库（SQLite/MySQL/Postgres）并写入新库，生成 `legacy-id-map` 报告；支持 `--dry-run`、`--source`、`--target`、事务/备份；
  - **ID 策略**：候选方案 A 保留旧数字 ID 为字符串主键（迁移最简单且兼容 CustomQuery URL）；方案 B 新雪花 ID + `legacy_id` 映射表 + 兼容路由（更符合新模型但复杂）。推荐在阶段 3 技术设计时用旧库样本验证后决策，默认优先保证 `CustomQuery.key` 与外部 URL 不变；
  - 映射：用户（密码哈希兼容性实测；不兼容则强制重置流程/一次性标记）、角色、订阅/分类/文章、Hook 配置/过滤 JSON（保持旧字段名与语义，API/UI 解析兼容）、CustomQuery 多对多与 key、Proxy、Resource（路径/文件复制）、WebhookLog/连接表、DailyCount；
  - 旧实例保留只读回退；不自动删除旧库或文件。
- **兼容策略**：
  - 旧 UI 路由可保留 HTTP 重定向或别名：`/feed`→`/feeds`、`/category`→`/categories`、`/article`→`/articles`、`/hook`→`/hooks`、`/custom-query`→`/custom-queries`、`/proxy-config`→`/proxy-configs`、`/resource`→`/resources`、`/webhook-log`→`/hook-logs`、`/personal`→`/personal`；`/admin/*` 保留管理员入口；
  - **必须保持**：`/api/custom-query/rss/:id?key=` 输出 URL（旧版外部订阅契约）；其他旧 REST API 是否提供 `/api/*` 兼容路径待决策点 2；
  - 旧环境变量提供映射文档与启动时兼容读取（`SESSION_SECRET`→`BETTER_AUTH_SECRET`、`BASE_URL`→`BETTER_AUTH_URL`、`DATABASE_*`→`DB_*`、`DATA_PATH`/`RESOURCE_DOWNLOAD_PATH` 等）。
- **质量与测试策略（规划）**：
  - 单元（Vitest）覆盖 lib/服务/迁移映射；API 集成/ e2e 覆盖鉴权、用户隔离、admin 权限；UI 采用 Playwright 做关键流程与移动端/暗色/视觉/a11y（axe）断言；
  - 文档门禁沿用 `lint-md`、`vitepress build`，实现阶段补脚本校验 i18n key parity 与禁止硬编码；
  - 所有阶段变更须通过 Review Gate 独立审计与项目质量门槛。

### 4.3 关键风险

- 旧版能力面很大（Hook 6 类 + 查询 + 资源 + 管理 + OIDC + 迁移），若按旧 roadmap 逐条平推容易再次停滞；必须按本草案切片、每阶段可演示可验收。
- `caomei-ui` 1.9.0 为较新版本（2026-12-20 发布），无破坏性 API，但仍存在默认外观/浮层/表单间距/Select 空值等消费方差异；需要精确锁定版本、按 1.9.0 升级指南与迁移文档逐项核对并建立视觉/交互回归。
- 旧数据迁移涉及 ID、多对多、JSON 配置与密码哈希，风险最高；必须先 dry-run 和真实样本验证，不能以“迁移脚本写完”代替验证。
- 旧用户可能只使用其中部分功能（阅读/推送/下载/BT），当前未做用户访谈；若按“全量承接”投入但需求集中，需在阶段 2 前抽检旧 issues/用户反馈。
- 新引入 i18n/移动端/a11y 会拉长每页开发时间；若不先立设计系统与验收模板，后续页面会重复返工。

## 5. 分期路线（2–4 个阶段切片，候选，未立项）

> 估算为规划估算，不含等待审批与外部依赖时间；每个阶段建议再拆成 5–8 个可交付任务并按规划规范登记迭代。阶段编号仅为本草案候选标签（阶段 1～4），不代表现行 `roadmap.md` 的阶段编号或已立项。

### 阶段 1：现代 UI/UX 基线 + 现有 RSS 核心重做（推荐优先）

- **目标**：先接入 `caomei-ui@1.9.0`，再逐步用其建立面向终端用户的现代应用基座，完成现有 RSS 核心页面的体验重做，并落地 i18n、暗色、移动端与 a11y 基线。
- **范围**：
  1. 依赖与工程基线：接入 `caomei-ui@1.9.0`（精确锁定）、`@lucide/vue` 直接依赖、`@nuxtjs/i18n` 10.x、按页面白名单替换 PrimeVue 并在阶段 1 收口时移除其依赖/插件/样式；Node engines 更新到 `>=22`（检验 CI/Docker 基础镜像）；升级 `docs/design/ui-framework.md` 为 caomei-ui 口径（随实现任务）。
  2. 应用壳与认证页面：`layouts/default.vue` + 响应式导航（桌面侧栏/移动抽屉或底部导航）、登录/注册/个人中心、路由中间件、未登录跳转；暗色三态（SSR 防闪烁）、i18n 语言切换、全局 Toast/Confirm Provider。
  3. 现有核心页面重做：`/feeds`（快速添加 + 编辑/新建抽屉 + 启用/刷新/删除 + 分类/错误状态 + OPML 导入导出）、`/categories`（卡片/列表 + 新建编辑删除）、`/articles`（列表筛选/批量已读/详情阅读抽屉/响应式）、`/`（用户工作台替代健康检查页）；补 ProxyConfig 页面（已有 API）作为配置类页面样板可放阶段 1 末尾或阶段 2 开始。
  4. 体验与可访问性：空/加载/错误/骨架屏三态、危险操作确认、表单 Zod/字段校验与错误关联、键盘/焦点/可访问名、移动端 390/768 视口适配、浅/深对比度检查；建立 i18n zh-CN/en-US 词条与 key parity 检查。
  5. 测试与基线：为上述页面补关键流程 e2e/单元测试、Playwright 移动/暗色/关键页视觉基线与 a11y 扫描；旧 API/服务测试保持通过。
- **验收标准**：
  - 仓库中无 PrimeVue 组件/依赖/`pi pi-*` 残留；`caomei-ui` 为唯一组件库；`node` 版本约束与 CI/Docker 一致；
  - 登录/注册/个人中心与 `/feeds`、`/categories`、`/articles` 在桌面与 390/768 视口下可用，无横向溢出，暗色/浅色/跟随系统切换无闪烁且可持久化；
  - OPML 导入/导出、快速添加、CRUD 全流程有 e2e 或 API+UI 验收证据；空/加载/错误态完整；危险操作有确认；
  - zh-CN / en-US 全量 UI 文案可切换，无硬编码新增文案（检查通过）；caomei-ui 内建文案随语言切换（非预注册语言注册正确）；
  - 图标按钮有可访问名、表单 label/错误关联、焦点环与键盘操作通过检查；关键页面 axe 无严重违规或已登记例外；
  - 现有 `lint` / `typecheck` / `test` / `build` 与新增检查通过，独立 Review Gate Pass。
- **依赖/前置**：确认具体实施方案、i18n 路由/语言范围、管理端权限边界、Node >=22 环境；现有 Feed/Category/Article API 与认证服务；caomei-ui 1.9.0 文档/迁移映射。
- **工作量估算**：约 15–22 人日（3–4 周，按 1 名全栈开发估算）；切片顺序与优先级以 [四阶段实施方案](./2026-12-20-caomei-ui-1.9.0-four-stage-implementation-plan.md) §3.1 的 S1.0–S1.4 为准（本草案不再另立 3 迭代拆分）。
- **风险与放弃条件**：
  - 若 caomei-ui 1.9.0 在关键页面出现无法绕过的组件能力缺口（如 DataTable/Select/Dialog 交互 blocker），暂停该页迁移并登记上游/替代方案，**不引入第二套长期 UI 库**；先以 `momei`/`caomei-auth`/`dependfix` 的已验证模式定位；
  - 若移动端/无障碍/i18n 范围导致单个迭代超载，优先保证核心页面（feeds/articles）质量，其余页面按同一规范排后续迭代，不降低验收标准；
  - 若 Node >=22 与现有部署镜像/CI 冲突且短期无法解决，先固定本地/CI 版本策略再开工，避免中途返工。

### 阶段 2：Hook 引擎与自定义查询承接（核心业务价值）

- **目标**：把旧版“核心竞争力”——6 类 Hook、规则过滤/排除、反转触发、执行日志与自定义查询输出——在现代 UI 体验下完整承接。
- **范围**：
  1. 数据模型与迁移：Hook、HookLog、CustomQuery、Resource、DailyCount 及连接表实体与迁移（SQLite/PG/MySQL 兼容策略参考现有 `scripts/fix-migrations.mjs`）；旧 Hook/CustomQuery JSON 字段校验用 Zod；保留旧字段语义。
  2. 执行引擎：Hook 调度/队列、6 类 Hook（notification via push-all-in-one、webhook、download、bitTorrent via qBittorrent、aiSummary via OpenAI 兼容、regular 正则替换）、filter/filterout 正则匹配、反转触发（失败时 notification/webhook，权限限制 stack 泄露）、重试/超时/并发/日志落库与保留清理；SSRF/目标校验、日志脱敏。
  3. 用户端页面：`/hooks`（列表 + 按类型结构化表单/高级模式 + 过滤条件可读编辑 + 关联订阅/代理）、`/custom-queries`（scope/过滤/AI 开关/格式/生成 URL 复制）、`/proxy-configs`、`/resources`、`/hook-logs`（筛选/详情/分页）；统一 i18n/移动端/暗色/a11y/三态/危险确认与 Toast 体验。
  4. 自定义查询输出：RSS 2.0 / Atom / JSON Feed（引入/复用 `feedsmith` 或旧 views 逻辑）、按 key 访问与缓存；保留 `/api/custom-query/rss/:id?key=` 兼容路由。
  5. 测试：Hook 规则/执行器单测与固定外部服务 mock、SSRF 与日志脱敏、权限隔离、CustomQuery 输出契约测试；页面关键流程 e2e。
- **验收标准**：
  - 旧版 6 类 Hook 均可在新页面创建/编辑/启用-停用/删除，配置字段与旧版语义对齐（列出逐类型字段矩阵并验证），触发后产生可查询日志；反转触发与失败处理可用；
  - 过滤器/排除规则（含正则）与旧版行为一致，有样例覆盖；异常、超时、重试与日志脱敏有测试证据；
  - CustomQuery 可按全部/分类/订阅范围过滤，输出 RSS 2.0/Atom/JSON Feed 且 key 校验、缓存、AI 总结开关符合旧版语义；旧式访问 URL 可用；
  - 页面在桌面/移动、浅/深、zh-CN/en-US 下可用且符合阶段 1 设计规范；关键表单/日志页可访问性检查通过；
  - 独立 Review Gate Pass；外部依赖均有 mock，不在测试中调用真实生产服务。
- **依赖/前置**：阶段 1 的 caomei-ui 设计系统、i18n/a11y/移动端规范、Toast/Confirm/表单模式；旧 Hook/CustomQuery 字段与执行逻辑（只读参考 `rss-impact-server`）；`push-all-in-one`/`@cao-mei-you-ren/qbittorrent`/`openai`（或等价 OpenAI 兼容调用）/`feedsmith` 等依赖选型与安全评估；数据模型设计评审（先落数据库设计更新）。
- **工作量估算**：约 20–32 人日（4–6 周），建议拆为两个迭代：Hook 实体+通知/Webhook/正则/AI 核心+日志（10–16 人日）、自定义查询+下载/BT+代理/资源/日志页面收口（10–16 人日）。若资源有限，先做最常用的 notification/webhook/regular/custom-query 垂直切片。
- **风险与放弃条件**：
  - 范围过大（6 类 Hook + 查询 + 资源 + 日志 + 3 类外设）是首要风险；若一个迭代无法完成，优先保留 notification/webhook/regular/aiSummary 与自定义查询（主要存量价值），download/bitTorrent 可排下一迭代，但**不得静默丢弃旧功能**，需登记 backlog 与用户确认；
  - 旧 Hook 配置 JSON 兼容若无法覆盖（字段漂移/校验过严），先做只读兼容解析与迁移报告，不阻塞其他 Hook 类型；若严重到无法承接已有配置，则停止该 Hook 类型的 UI 化并保留后端兼容层；
  - 外部服务（AI/BT/推送/下载）不可用导致测试不稳定时，全部走 mock/适配层，不因外部波动回退功能。

### 阶段 3：管理端、旧版迁移与交付（承接闭环）

- **目标**：完成仅管理员可见的现行管理功能，提供可审计的旧数据迁移与兼容部署路径，达到可对外发布的承接版本。
- **范围**：
  1. 管理端：`/admin/users`（用户列表/筛选/创建/编辑/删除/角色；非管理员不可见/不可访问）、`/admin/system`（数据库/OS 信息、SQLite vacuum、禁用空订阅等，危险操作二次确认与管理员鉴权）、`/admin/daily-count`（统计表/图表与重新统计，可选 `CaomeiChart`）；管理端移动端/暗色/i18n/a11y 与编辑体验达标。
  2. 认证与账号补齐：旧 OIDC/Auth0 兼容登录（按旧 `docs/oidc-compatibility.md` 安全约束，Better-Auth OAuth/插件选型需先做兼容性 spikes），个人中心改密/资料/API Token（若保留旧 accessToken 语义）；`demo` 角色/账号策略按决策落地。
  3. 旧数据迁移工具：`scripts/migrate-legacy.ts`（或等价 CLI）支持 SQLite/MySQL/Postgres 源库 dry-run/正式导入/报告；用户/密码/角色/第三方账号、分类/订阅/文章、Hook/自定义查询/多对多、代理/资源（文件）、日志/日统计映射；ID 策略与旧 `CustomQuery.key`/URL 兼容；备份/回滚指引与迁移结果校验清单；用构造旧库 fixture 与真实脱敏样本验证。
  4. 兼容与部署：旧 UI 路由重定向；旧环境变量兼容映射与 `docs/usage.md` 更新；Dockerfile（修复/验证当前 `scripts/minify-docker.mjs` 等构建链路）与 docker-compose、SQLite/PG/MySQL 冒烟；CI 质量门（lint/typecheck/test/build/docs）与首个发布 checklist；旧实例只读回退说明。
  5. 文档：迁移指南、部署/环境变量、使用说明、管理员/权限说明、故障排查；同步更新 roadmap/migration/todo 状态（用户批准后）。
- **验收标准**：
  - 普通用户无法在导航/直接 URL/API 访问任何 `/admin/*` 能力（返回 403/跳转）；管理员可完整使用用户/系统/日统计功能；危险操作有确认与审计/日志；
  - 迁移工具在至少一份构造旧库与一份实际旧版样本（脱敏）上 dry-run 成功，报告 0 未解释丢失；正式导入后，旧 CustomQuery URL 仍可返回正确内容，旧 Hook 配置在新 UI 可打开/触发，用户能用旧邮箱/密码（或明确的密码重置流程）登录；
  - 单 Docker 应用能启动并完成 RSS 抓取/阅读/Hook 最小链路；数据库备份恢复/回滚步骤经过演练；文档与实现一致；
  - 全量质量门与独立 Review Gate Pass；首个可发布版本 checklist 全部通过。
- **依赖/前置**：阶段 1/2 完成（至少所有被迁移实体与用户端流程稳定）；决策点 2/4 明确；旧版数据样本与测试环境；OIDC 兼容性 spike 结果；部署目标环境（Node >=22 镜像、数据库）。
- **工作量估算**：约 12–20 人日（3–4 周）；迁移工具+验证占 5–8 人日、管理端 4–6 人日、OIDC/兼容/部署文档 3–6 人日。
- **风险与放弃条件**：
  - 迁移无法保证旧 CustomQuery URL/Hook 配置不丢失时，**禁止建议旧用户切换**；先修复或提供并行运行/只读回退方案；
  - 迁移/回滚演练未通过不发布；OIDC 若与 Better-Auth 集成产生安全/兼容阻塞，先保留密码登录与旧版 OIDC 回退说明，不降级安全要求；
  - 若用户认为旧数据迁移成本高于价值，可缩减为“OPML + 用户/配置手工重建”的降级方案，但必须写清不支持项。

### 阶段 4：AI 友好与体验增强（可选，后置）

- **目标**：在旧版 AI Hook 能力已承接的基础上，用低耦合、可关闭的辅助功能提升“AI 友好”体验；不改变阶段 1–3 的承接主线。
- **范围候选（按决策点 5 裁剪）**：
  1. AI 辅助规则/过滤草稿：在 Hook/CustomQuery 编辑页，用户用自然语言描述筛选意图，调用用户自配的 OpenAI 兼容模型生成 filter/filterout 草稿（正则/字段），**只填入可编辑表单并要求用户确认后保存**，不自动启用；提供“无 AI 也可手动”路径与失败降级。
  2. 阅读页 AI 摘要/翻译快捷入口：复用已配置的 AI Hook/模型配置，对当前文章请求摘要或翻译并展示，明确标注生成内容与原文；复用旧版 `aiSummary` 配置与安全限制，不新增独立 AI 平台。
  3. AI 友好的输入/输出与文档：稳定输出 JSON Feed、结构化错误码、OpenAPI/类型说明、可复制 prompt 预设；评估是否提供小型 MCP/只读 API（仅在用户明确需要时立项，不默认纳入）。
  4. （明确不做）自动创建工作流、多 Agent 编排、自动修改 Hook/删除/下载等有副作用操作。
- **验收标准**：
  - 每项功能可逐个关闭、无硬编码密钥、模型端点/密钥沿用安全配置与脱敏；AI 失败/超时/无效响应均有清晰错误与手动路径；
  - 生成内容/规则必须经用户预览确认后才能保存；有提示词注入/SSRF/输出长度/日志脱敏测试；i18n/暗色/移动端/a11y 与其余页面一致；
  - 按评估矩阵评分与用户选择决定是否纳入，未纳入项登记 backlog/关闭。
- **依赖/前置**：阶段 2 的旧 AI Hook 配置/调用与 Hook/CustomQuery 页面稳定；决策点 5；用户自备模型/密钥与隐私说明。
- **工作量估算**：约 5–10 人日（1–2 周，单项 2–4 人日；可按用户选择只做 1 项）。
- **风险与放弃条件**：
  - 若用户不要求额外 AI 功能，或目标用户更愿意用外部工具，直接不启动本阶段（保留旧 AI Hook 承接即可）；
  - 若自然语言生成的规则误匹配/正则安全风险无法用预览+确认+测试控制，放弃该候选只保留预置模板；若引入超出旧版范围的 AI/工作流套件，需单独立项并重新审视定位边界。

## 6. 候选评估与优先级

### 6.1 分期优先级

| 优先级 | 阶段 | 理由 |
| :---: | :--- | :--- |
| 1 | 阶段 1 UI/UX 基线 + 现有 RSS 核心 | 所有后续页面的设计/组件/i18n/a11y/移动端基础，越早做越省返工；现有页面最少、迁移成本最低；可直接交付可见体验改善 |
| 2 | 阶段 2 Hook 与自定义查询承接 | 旧版真正的核心差异化资产；承接旧用户的关键；但依赖阶段 1 设计系统与组件模式 |
| 3 | 阶段 3 管理端/迁移/交付 | 决定“承接旧版”能否闭环与对外发布；依赖前两阶段实体与页面稳定，迁移需样本验证 |
| 4 | 阶段 4 AI 友好 | 可选增强，不阻塞承接主线；按用户价值与阶段 2 结果裁剪 |

### 6.2 AI 友好功能候选评估（沿用 [规划评估矩阵](../../standards/planning.md)）

> 评分：`Score = (Value + Alignment) / (Difficulty + Risk)`；1–5 分，分数仅作排序参考，最终由用户按决策点 5 裁定。AI 承接项（旧 `aiSummary` Hook、CustomQuery/Notification 的 AI 总结开关）属于阶段 2 必做功能，不在此表重复评分。

| 候选 | Value | Alignment | Difficulty | Risk | Score | 建议 |
| :--- | :-: | :-: | :-: | :-: | :-: | :--- |
| 阅读页 AI 摘要/翻译快捷入口（复用旧 AI 配置） | 4 | 4 | 2 | 2 | **2.00** | 阶段 4 首选候选（低复杂度、用户感知直接） |
| AI 辅助生成 Hook/CustomQuery 过滤规则草稿（预览+确认） | 4 | 4 | 3 | 3 | **1.33** | 阶段 4 备选；先做 editable draft，不自动保存 |
| AI/Agent 友好输出（JSON Feed/稳定错误码/OpenAPI/文档；MCP 另评估） | 3 | 4 | 2 | 2 | **1.75** | 前两项（JSON/文档/错误码）可并入常规工程；MCP 仅按需另立项 |
| 独立 AI 对话/自动化工作流/多 Agent 编排 | 2 | 1 | 5 | 4 | **0.33** | 不做（超出承接定位） |

## 7. 需用户裁定的决策点（≤5 条）

1. **新定位与分期优先级**：是否批准“承接 `rss-impact-server` / `rss-impact-web`、不做通用 RSS 竞争”的定位，并以 **阶段 1 → 阶段 2 → 阶段 3 → 阶段 4（可选）** 的顺序推进？是否认可先做 **登录/应用壳 + `/feeds` 样板页** 作为第一步？（推荐：批准定位与阶段 1 优先；阶段 4 待前 3 阶段后决定。）
2. **旧版兼容与迁移口径**：迁移方式是 **新建库导入（推荐，保留旧实例只读回退）** 还是原位升级？ID 策略选保留旧 ID 字符串以兼容 `CustomQuery` URL，还是新雪花 ID + `legacy_id` 映射+兼容路由？除 `/api/custom-query/rss/:id?key=` 外，是否需要兼容旧 REST API 路径（`/api/feed` 等）？（推荐：新建库导入 + 兼容旧 CustomQuery URL；旧 REST 路径若已无外部调用不强制兼容，但需书面确认。）
3. **i18n 首发范围与 URL 策略**：首发是否仅 `zh-CN` + `en-US`（其余后续按需，不做 17 语）？路由采用 `prefix_except_default`（默认中文无前缀，其他语言带 `/en-US` 前缀，沿用下游经验）还是 `no_prefix`（仅 cookie/用户偏好）？是否把用户语言偏好写入账号字段？（推荐：`zh-CN`+`en-US`、`prefix_except_default`、用户偏好后续可持久化；此项影响 URL 与登录后体验。）
4. **管理端权限边界**：管理员是否只需可见/操作 `/admin/users`、`/admin/system`、`/admin/daily-count`，还是也要像旧版一样在普通数据页面查看/操作**所有用户**的订阅/Hook/日志？（推荐：先只做 admin-only 管理页面 + 普通数据严格按用户隔离；若确需旧版“管理员看全量数据”，另列需求并补权限审计。旧 `demo` 角色/账号是否保留也请一并裁定——推荐改为可选演示模式或暂不迁移，避免与 Better-Auth 角色混淆。）
5. **AI 辅助范围（阶段 4）**：是否同意只把旧版 AI Hook 作为阶段 2 承接必做项，阶段 4 仅从“阅读页摘要/翻译入口”和“自然语言规则草稿”中按需选入 1–2 项，且全部采用用户自配模型、预览确认、可关闭？是否明确排除独立 AI 对话/工作流编排/MCP 平台？（推荐：同意该边界；若首版只做承接，可先不排阶段 4。）

## 8. 建议第一步

1. **先落设计基线与组件验证**（阶段 1 第 1 个迭代）：在独立分支/迭代中接入 `caomei-ui@1.9.0`、`@lucide/vue`、`@nuxtjs/i18n`，按 1.9.0 迁移文档与 1.8.0 下游经验搭建主题 token、应用壳、Toast/Confirm/Tooltip Provider、i18n locale registry/语言切换、暗色三态与全局样式；按页面白名单逐步替换 PrimeVue，阶段 1 收口时删除 PrimeVue。
2. **以 `/feeds` 订阅管理作为首个全链路样板页**：实现列表（桌面表格/移动卡片）、快速添加（URL 预览）、新建/编辑抽屉、启用/停用/刷新/删除、OPML 导入导出、空/加载/错误/骨架屏、确认弹窗、i18n、暗色、移动端与 a11y；完成后用浏览器验证（桌面/390/768、浅/深、键盘/axe）与测试作为验收证据。
3. **样板页通过独立 Review Gate 后**，把同一套模式复制到 `/categories`、`/articles`（阅读列表/详情）与 `/proxy-configs`，再按阶段 2 进入 Hook/自定义查询。

## 9. 未验证假设与风险

- **旧用户真实需求未采样**：本次只读仓库与文档，未访问旧版 issue/用户访谈；若旧用户主要只用订阅阅读或仅用个别 Hook，阶段 2/3 的范围需据此调整。
- **密码哈希/OIDC 兼容性未实测**：旧版 bcrypt 哈希能否被 Better-Auth 直接验证、旧 Auth0/OIDC 身份如何映射到 Better-Auth Account、旧 `accessToken`/`demo` 角色兼容方案需在阶段 3 做技术 spike 验证，当前不作“必然兼容”承诺。
- **ID/迁移方案未验证**：保留旧 ID 与雪花 ID 的取舍需用旧库样本验证约束冲突；`legacy_id` 映射对旧 UI 路由/API/第三方 CustomQuery 订阅者的影响需在阶段 3 细化。
- **caomei-ui 适配经验来自本地下游 1.8.0 记录与 caomei-ui 1.9.0 文档只读核对**（momei / dependfix / caomei-auth 文档记录与 `caomei-ui` 1.9.0 升级指南/PrimeVue 迁移页）：本仓库尚无真实接入运行证据；需在阶段 1 按 1.9.0 文档逐项验证（尤其 `Select` 空值选项限制与 `required`、`DataTable` 无 `Column`/无 `size`、`Dialog` 最大化/宽度与 `--caomei-z-global`、`ToastProvider` 根位置、Node >=22、FormItem 间距、浮层自动层级、MultiSelect 宽度 1.9.0 修复、`registerLocale`、`@lucide/vue` 直接依赖）。
- **Node >=22 与部署基线的实际影响未验证**：caomei-ui 1.9.0 `engines.node >= 22` 与当前 `package.json` `>=20`、Docker/CI 镜像的差异需在阶段 1 验证。
- **工作量估算为静态分析估算**：未包含完整测试/视觉基线首次建设的波动、外部服务调试（OIDC/AI/qBittorrent/推送）和用户审批等待；按阶段拆迭代并在每个迭代末重新估算。
- **AI 功能价值未验证**：阶段 4 候选仅评分，不代表用户愿意使用或模型输出质量达标；必须由用户选择并设放弃条件。
- **文档/质量门现状**：本仓库目前仅配置 `lint-md` 与 `vitepress build` 等基础文档检查，尚无下游项目那种 i18n/视觉/a11y 自动门禁；阶段 1 需按本草案补齐，不能假设现有门禁可覆盖。

## 10. 证据索引

- 本仓库：`package.json`、`nuxt.config.ts`、`plugins/primevue.ts`、`.nuxt/components.d.ts`、`server/entities/*`、`server/api/**`、`lib/rss/**`、`pages/*.vue`、`layouts/default.vue`、`composables/{use-auth,use-theme}.ts`、`docs/plan/{roadmap,migration,todo,backlog}.md`、`docs/design/{database,authentication,ui-framework}.md`、`docs/standards/{planning,documentation,development,git,ai-collaboration}.md`。
- 旧版参考（只读）：`/root/projects/rss-impact-server`（`src/db/models/*.entity.ts`、`src/models/*.ts`、`src/controllers/**`、`src/services/tasks/tasks.service.ts`、`src/utils/check.ts`、`src/constants/**`、`docs/*.md`）、`/root/projects/rss-impact-web`（`src/router/index.ts`、`src/views/**`、`src/components/{CrudList,CrudForm}.vue`、`package.json`）。
- 下游 caomei-ui 接入参考（只读）：`/root/projects/caomei-ui`（`CHANGELOG.md`、`docs/release-notes/1.9.0-upgrade.md`、`docs/release-notes/1.8.0-upgrade.md`、`docs/guide/primevue-migration.md`、`docs/guide/vuetify-migration.md`、`docs/components/**`）、`/root/projects/momei`、`/root/projects/caomei-auth`、`/root/projects/dependfix` 的 1.8.0 升级记录与 UI/i18n/a11y 规范文档。
- 外部版本事实：`caomei-ui` 1.9.0（2026-12-20 发布，`https://github.com/CaoMeiYouRen/caomei-ui/blob/master/CHANGELOG.md`、`https://github.com/CaoMeiYouRen/caomei-ui/blob/master/docs/release-notes/1.9.0-upgrade.md`）；上游 1.9.0 无破坏性 API，新增 Select/AutoComplete `required`、Dialog `maximizable`、`registerLocale()` 运行期响应、MultiSelect 宽度修复、`--caomei-z-global`、DataTable `tableStyle` 等。下游 `momei`/`dependfix`/`caomei-auth` 本地记录仍为 1.8.0 升级经验（2026-12-19），1.9.0 尚未有下游升级实证。

> 后续动作：用户按 §7 裁定后，另开任务将选定的阶段登记为正式规划（更新 `roadmap.md` / `todo.md` / 必要的设计文档，视需要更新 `.session/`），并由实现任务按 PDTFC+ 推进；本草案不自行启动实现。
