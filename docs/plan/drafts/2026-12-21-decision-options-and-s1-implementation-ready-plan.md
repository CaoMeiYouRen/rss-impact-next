# RSS Impact Next 决策细化与 S1.0 / S1.1 实施就绪计划（草案，2026-12-21）

> **状态：2026-12-21 已获用户确认并进入实施；S1.0–S1.4 已按本计划落地，阶段 1 已完成（独立 Review Gate Pass）。** 本文件为当时形成的规划依据（决策选项与 S1.0/S1.1 文件级计划），实施状态以 `docs/plan/todo.md`、`docs/plan/roadmap.md` 与验证证据为准。
>
> **关联文档**：[四阶段实施方案（草案）](./2026-12-20-caomei-ui-1.9.0-four-stage-implementation-plan.md)、[新定位规划候选（方向已采纳）](./2026-12-20-repositioning-next-phase-candidates.md)、[UI/UX 与 caomei-ui 迁移方案（草案）](../../design/drafts/2026-12-20-ui-experience-redesign.md)、[当前待办](../todo.md)、[积压待办](../backlog.md)。

## 0. 结论摘要

- **4 项决策推荐（详见 §2）**：
  1. 旧库迁移：**离线迁移 CLI + 新建库导入 + 旧实例只读回退**，保留旧数值 ID（字符串主键）与 `CustomQuery.key`/访问 URL；旧 UI 路由重定向；旧 REST API 不做默认全量兼容（可选阶段 3 别名层）。
  2. i18n：**`zh-CN`（默认）+ `en-US`，`prefix_except_default`**；旧中文页面在未重做前暂不迁移文案（S1.1–S1.3 按页面替换），新页面/应用壳/认证页零硬编码；API 错误文案阶段 3 再统一错误码本地化。
  3. Admin/demo：**admin 初期限于 `/admin/*` 管理页，普通业务数据严格按用户隔离**；不新增第三个认证角色；`demo` 仅在确有演示站需求时用可选受限账号/环境变量模式，不默认启用。
  4. AI 范围：阶段 2 必做旧 AI Hook 承接；阶段 4 仅按需选 **阅读页摘要/翻译入口** 或 **自然语言规则草稿**（先推荐阅读页入口），均需用户配置模型、预览确认、可关闭；不做对话/工作流/Agent/MCP 平台。
- **S1.0 就绪结论**：先升级 Node `>=22`、精确锁定 `caomei-ui@1.9.0` + 直接依赖 `@lucide/vue`、接入 `caomei-ui/nuxt` 与 token 桥接；保持 PrimeVue 原样并立“页面白名单共存”规则；不改变现有业务逻辑与数据库。S1.0 前置条件与用户确认项见 §3.1。
- **S1.1 就绪结论**：在 S1.0 基础上新增 `@nuxtjs/i18n ~10.7.0`（参考下游版本；`vue-i18n` 按实际解析、caomei-auth 为 `11.4.24`）与 Playwright/axe 测试基线，落根 Provider、响应式应用壳、`/login`、`/register`、三态主题（SSR 防 FOUC）、`zh-CN/en-US` 文案、路由守卫与 a11y 基线；旧 `pages/feeds|categories|articles` 暂保留 PrimeVue 至 S1.2/S1.3。
- **本轮仅文档**：新增本文件并更新关联草案、backlog/todo 指针、README 索引；不改 `AGENTS.md`、`docs/standards/*`、技能文件或运行时代码。

## 1. Git 与仓库基线核对（2026-12-21）

| 项 | 事实 | 证据 |
| :--- | :--- | :--- |
| 分支 / HEAD | `master` @ `d5c2e6f`（2026-12-20 23:59:24 +0800，`docs(plan): 细化四阶段实施方案并更新 caomei-ui 1.9.0 方案`） | `git log -1` |
| 工作区 | 干净（本轮开始前 `git status --porcelain` 无输出） | `git status` |
| 远端 | `origin` = `git@github.com:CaoMeiYouRen/rss-impact-next.git`；本地仅有 `refs/heads/master`，无 `origin/master` 跟踪引用；上一轮 `git ls-remote origin` 无输出（远端无可见引用） | `git branch -vv`、`git show-ref`、`git ls-remote` |
| 同步结论 | 本地提交未同步到远端；本轮仍不 push | 同上 |

**当前关键代码事实（只读核对，作为 S1.0/S1.1 依据）**

- `package.json`：`nuxt ^4.3.1`、`vue ^3.5.29`、`primevue ^4.5.4`、`@primevue/themes ^4.5.4`、`@primevue/auto-import-resolver ^4.5.4`、`engines.node >=20`；无 `caomei-ui`、`@lucide/vue`、`@nuxtjs/i18n`、Playwright/axe。
- `plugins/primevue.ts`：注册 5 个组件（`Button`/`Card`/`ConfirmDialog`/`Tag`/`Toast`）+ `Tooltip` 指令；页面使用的 `DataTable`/`Column`/`Dialog`/`InputText`/`Textarea`/`Select`/`InputSwitch`/`ProgressSpinner`/`Paginator` 未注册；未声明 `primeicons`。
- `layouts/default.vue`：PrimeVue `<Toast/>`/`<ConfirmDialog/>` 在布局内；`app.vue` 仅引入 `assets/css/main.css` 并渲染 `NuxtLayout/NuxtPage`。
- `composables/use-theme.ts`：只有 light/dark 两态，客户端 `localStorage` + `onMounted` 初始化，无 SSR 首帧保护；`assets/css/main.css` 自定义少量 `--primary-color` 等变量。
- `composables/use-auth.ts` / `lib/auth-client.ts`：封装 `authClient.useSession`、`signIn.email`、`signUp.email`、`signOut`；`lib/auth.ts` 配置 Better-Auth Email/Password，`User.role` 单值（`UserRole.USER`/`ADMIN`），无 `username` 字段。
- `server/entities/base-entity.ts`：`@PrimaryColumn('varchar', length 255) id`，`@BeforeInsert` 仅在 `id` 缺省时生成雪花 ID —— **迁移时可保留旧数值 ID 字符串**。
- 旧版 `rss-impact-server/src/main.ts:61`：`app.setGlobalPrefix('/api')`；旧 CustomQuery 路由 `@Controller('custom-query')` + `@Get('rss/:id')`，即外部契约路径为 `/api/custom-query/rss/:id?key=...`。
- 现有页面 `pages/{feeds,categories,articles,index}.vue` 约 147 处中文文案；`server/utils/errors.ts`/API 错误消息为中文硬编码（阶段 1 前端文案先迁移，API 本地化后置）。
- 现有测试/配置：`vitest.config.ts` 为 Node 环境 Vitest；无 `playwright.config.ts`、无 `tests/e2e`；`docs/standards/testing.md` 仅写 Vitest + `@nuxt/test-utils`；`AGENTS.md` 当前阶段仍写 Phase 1（AI 基建最小更新仍待方案确认后实施）。

## 2. 四项待裁定决策：选项、推荐、影响与验收

### 2.1 决策 ①：旧库迁移与 URL/API 兼容策略

| 选项 | 做法 | 优点 | 代价/风险 |
| :--- | :--- | :--- | :--- |
| **A（推荐）离线迁移 CLI + 新库导入 + 旧实例只读回退** | 读取旧 SQLite/MySQL/Postgres（只读），写入一个新建的 next 数据库；保留旧数值 ID 为字符串主键；原样保留 `CustomQuery.key`；旧 UI 路由重定向；保留 `/api/custom-query/rss/:id?key=`；旧 REST API 不默认全量兼容；提供 dry-run 报告/备份/回滚 | 不破坏旧库，可反复 dry-run；ID/外键/URL 兼容最简单；失败可回退旧实例；`BaseEntity` 已支持保留外部 id | 迁移工具开发/测试（阶段 3 约 5–8 人日）；密码哈希兼容需先实测；旧 Hook/自定义查询 JSON 需兼容校验；旧 REST 外部调用方需另行通知或阶段 3 加别名 |
| B 新雪花 ID + `legacy_id` 映射 + 兼容查询层 | 迁移生成新雪花 ID，新增 legacy 映射表，CustomQuery URL 通过兼容路由按 legacy id 查询 | 新模型 ID 统一；旧数据不占用新主键空间 | 所有外键需二次映射；兼容层与长期维护成本高；URL/日志/文章关联更易出错 |
| C 原位升级旧数据库/保留旧服务读旧库 | 直接把旧库交给 next 启动或在旧库上做 schema 迁移 | 表面省去一次导入 | 旧 schema（自增 id/多角色/旧表名）与 next 差异大，回滚困难；不推荐 |

**推荐 A 的原因**：`BaseEntity` 已是字符串主键且仅在缺失时生成雪花 ID，保留旧数字 ID 字符串几乎不增加模型成本；旧版 CustomQuery URL 含 `id`+`key`，保持 ID 即保持契约；旧库只读回退最安全。

**影响面与待改文件（阶段 3 执行，本次只规划）**

- 新增 `scripts/migrate-legacy.ts`（或 `scripts/migration/legacy-cli.mjs`，按实际技术选型）：`--source`/`--target`/`--dry-run`/`--report`/`--backup`；
- 新增 `tests/fixtures/legacy-db/`（旧版 schema fixture）与迁移测试 `tests/integration/migration.spec.ts`；
- 新增/扩展 `server/api/custom-query/rss/[id].get.ts`（兼容 `/api/custom-query/rss/:id?key=`，与替代实现保持一致）；
- 新增路由重定向：`server/middleware/legacy-routes.ts` 或 `nuxt.config.ts` `routeRules`（`/feed→/feeds` 等）；
- 更新 `docs/usage.md`/迁移指南与 `.env.example`（旧 `DATABASE_*`→新 `DB_*`、`SESSION_SECRET`→`BETTER_AUTH_SECRET`、`BASE_URL`→`BETTER_AUTH_URL` 等映射提示）；
- 用户映射涉及 `server/entities/user.entity.ts`、`lib/auth.ts`（`username→name`、角色映射、OIDC `account`、密码哈希策略）；`demo` 策略见 §2.3；`accessToken` 是否保留见兼容说明。

**验收标准**

- 对 fixture 旧库与脱敏旧版样本 dry-run 成功，报告 0 条未解释丢失（表行数/关系/JSON 配置/文件数对账）；
- 正式导入后旧用户可用旧邮箱/密码登录（或给出明确的一次性密码重置流程）；旧 Hook 配置可在新 UI 打开并通过校验；旧 CustomQuery URL 仍输出正确 RSS/Atom/JSON；旧 UI 路由重定向生效；
- 迁移过程不修改源旧库；备份与回滚步骤经过演练；`CustomQuery.key` 不变。
- **主要风险/放弃条件**：密码哈希不兼容且无重置通道、Hook JSON 大量校验失败、文件路径/大表迁移不可控时，**不切换旧用户**，保留旧实例继续运行并把迁移问题登记为阻塞；阶段 3 可通过“仅 OPML + 用户/配置手工重建”降级并明确能力缺失。

### 2.2 决策 ②：i18n 语种与 URL 策略

| 选项 | 做法 | 优点 | 代价/风险 |
| :--- | :--- | :--- | :--- |
| **A（推荐）`prefix_except_default` + `zh-CN`/`en-US`** | `@nuxtjs/i18n ~10.7.0`（下游同代际），默认 `zh-CN` 根路径无前缀，`en-US` 使用 `/en-US/...`；cookie 检测/切换；模块化 JSON 词条懒加载；`CaomeiConfigProvider` 同步组件文案 | 默认中文旧链接/路由重定向不受影响；英文有独立可分享/可索引 URL；与 momei/caomei-auth 经验一致 | 路由需随 locale 生成链接；`middleware/auth` 重定向需带 locale；需建设词条与 key parity 测试；现有 147 处中文需按页面迁移（旧页未重做前保留） |
| B `no_prefix`（cookie/用户偏好切换） | 所有页面 URL 不变，仅 cookie/localStorage 记录语言 | URL 最简单，改动路由最少；自托管应用可接受 | 无独立语言 URL，难以分享/SEO；搜索引擎通常只看到一个语言版本；后续切换策略需迁移 |
| C 首发更多语种（如 `zh-TW`/`ja-JP`/`ko-KR`）或暂不做 i18n | 引入更多语言或延后 i18n | 覆盖更多用户（但本仓库旧版无 i18n） | 翻译审校/词条维护成本高；阶段 1 交付变慢；不推荐在承接首期扩大 |

**推荐 A 的理由**：旧版所有路由无语言前缀，`zh-CN` 作为默认根路径能无缝承载旧路由重定向；`en-US` 独立前缀满足可分享与基本 SEO；`zh-CN`/`en-US` 已是 caomei-ui 预注册语言，接入成本最低；与下游项目经验一致。

**影响面与现有中文硬编码**

- 现有中文硬编码位于 `pages/{feeds,categories,articles,index}.vue`（约 147 个中文片段）、`components/layout/*.vue`、`plugins/primevue.ts` 相关布局文案；`server/utils/errors.ts` 与 API 错误消息亦为中文（本轮不做，阶段 3 设计稳定错误码 + `Accept-Language` 本地化）。
- 迁移策略：**S1.1 只迁移新/改的应用壳、登录/注册、主题/语言切换、`pages/index.vue`（重做后）**；旧 `feeds/categories/articles` 保留原始中文至 S1.2/S1.3 重做时同步迁移；`S1.4` 做全仓硬编码/残留检查。旧页面未迁移期间不参与语言切换验收（明确列入未覆盖边界），避免一次性大爆炸改所有旧页。
- 文件（S1.1 实施时）：`nuxt.config.ts`（i18n module/config）、`i18n/config/locale-registry.ts`、`i18n/locales/{zh-CN,en-US}/{common,app,nav,auth,errors}.json`、`plugins/caomei-locale.ts`、`components/layout/language-switcher.vue`、`middleware/auth.ts`（locale-aware redirect）、`tests/unit/i18n/*`、`tests/e2e/i18n.spec.ts`。
- SEO/路由影响：自托管应用 SEO 非首要；`prefix_except_default` 下默认中文 URL 不变，英文带前缀；`<html lang>` 随 locale；不需要 sitemap/hreflang 放量，保持简单；CustomQuery RSS 输出为服务端 API，不参与前端 locale 前缀，保持 `/api/custom-query/rss/:id?key=` 不变。

**验收标准**

- S1.1 应用壳/认证/首页重做部分 100% 走 i18n，`zh-CN`/`en-US` 无 raw key、无未翻译缺失；caomei-ui 内建文案随语言切换；`<html lang>` 与路由一致；
- 切换语言不丢失当前状态、登录重定向保留 locale；旧页面未覆盖项有清单并在 S1.2/S1.3 完成；
- `tests/unit/i18n` + `tests/e2e/i18n` 通过；旧 `/feeds` 等根路径仍可服务中文。

### 2.3 决策 ③：Admin 跨用户权限与 demo 角色边界

| 选项 | 做法 | 优点 | 代价/风险 |
| :--- | :--- | :--- | :--- |
| **A（推荐）管理页 admin-only + 普通数据严格用户隔离；不新增第三角色** | `/admin/users`、`/admin/system`、`/admin/daily-count` 仅 admin 可见/可访问；普通业务 API 保持 `userId` 归属检查，admin 也不能默认读写他人 feeds/hooks；需要排障另设只读审计视图；`demo` 仅在演示站需要时用 `DEMO_MODE`/受限账号策略，不默认启用 | 权限面最小、最符合安全规范；现有 `requireAuth`/`requireAdmin` 与实体 `userId` 可直接复用；实现成本低 | 不完全保留旧版 admin 可操作全量用户数据的行为（需在迁移说明写明）；若确有旧管理员依赖需后置只读视图 |
| B 保留旧版 admin 跨用户数据访问 | 在 `requireAuth`/查询中 admin 可绕过 `userId` 过滤并操作所有用户数据 | 与旧版管理员行为一致 | 需全局审计所有 API/关联查询、测试越权与防止泄露代理/密钥；权限回归面大；UI 需选择/切换用户；风险高 |
| C 新增 `demo` 独立角色/账号 | 扩展 Better-Auth `role` 枚举/角色表，加入 `demo` 限制 | 语义清晰、可独立审计 | 与 Better-Auth 当前单 `role:string` 字段及旧数据映射更复杂；需要规则（禁改资料/密码/删除等）与测试；首期无强需求 |

**推荐 A 的理由**：用户新定位要求“管理功能保留、仅管理员可见”，并未要求管理员默认跨用户操作；A 以现有角色与归属检查为基础最小化安全面。旧版 `demo` 账号若演示站需要，可后续用环境变量/受限标记实现，不抢在阶段 1 扩认证模型。

**影响面与验收**

- 文件（阶段 3 实施）：`middleware/admin.ts`（新）、`pages/admin/{users,system,daily-count}.vue`、`components/layout/app-sidebar.vue`（按 `isAdmin` 渲染管理分组）、`server/utils/session.ts` 复用 `requireAdmin`；普通 API 不改成绕过归属；`docs/usage.md` 说明 admin 边界与 demo 策略。
- 验收：普通用户直接访问 `/admin/*` 与调用管理 API 均被拒（403/跳转），导航不显示管理入口；admin 可操作管理页；普通业务 API 用户隔离回归测试全绿；`demo` 按最终选择有明确文档/开关（默认关闭，不误启用）。
- 迁移影响：旧 `roles: ['admin','user']` 映射为 `role='admin'`，其他（含 demo）映射为 `user`；如保留演示账号需另加受限标记/环境变量。

### 2.4 决策 ④：AI 辅助范围

| 选项 | 范围 | 优点 | 代价/风险 |
| :--- | :--- | :--- | :--- |
| **A（推荐）旧 AI Hook 必做承接 + 阶段 4 可选 1 项（先阅读页摘要/翻译入口）** | 阶段 2 迁移旧 `aiSummary` Hook（摘要/生成分类）及 Notification/CustomQuery 的 AI 开关；阶段 4 候选 4A：文章阅读页按需摘要/翻译入口；是否加入 4B 自然语言规则草稿由用户后续决定 | 先保证旧能力不漏；新增 AI 体验小、可关闭、对阅读直接有价值；不做大套件 | 需沿用旧 AI 配置/安全封装；阶段 4 仍增加 2–4 人日；4B 正则/规则误匹配需预览确认 |
| B 阶段 4 包含 4A + 4B（阅读入口 + 自然语言规则草稿） | 额外在 Hook/CustomQuery 编辑页做自然语言 → filter/filterout 草稿（只生成可编辑预览，不自动保存/启用） | 编辑体验提升，降低规则配置门槛 | 输出结构/正则安全/提示注入/预览校验成本更高（+2–3 人日）；需用户明确认可 |
| C 不做阶段 4，仅迁移旧 AI Hook | 阶段 4 整段省略 | 范围最小、最快承接 | 无新 AI 友好体验；后续想做需另立项 |

**推荐 A 的理由**：旧 `aiSummary` Hook 是功能承接必做项，不属于“新增 AI 功能”；阶段 4 的 4A 复用已配置模型凭证，风险低于 4B；若用户希望最小化，可直接选 C。**明确不做**：独立 AI 对话产品、自动工作流/多 Agent 编排、插件市场、MCP 平台（除非未来单独立项）。

**影响面与待改文件（阶段 2/4 实施）**

- 影响面：旧版 `aiSummary` Hook 配置语义与迁移、Hook/查询/通知执行引擎及对应页面；阶段 4A/4B 仅新增认证用户可用的 AI 辅助 API/前端动作，默认关闭/可配置，不改变数据库核心模型（阶段 2 的 Hook/CustomQuery 实体承载配置）。
- 阶段 2：`server/entities/hook.entity.ts`（`config` JSON 含 AI 字段）、`server/services/hook/*` AI 执行/重试/日志脱敏、`server/schemas/hook.ts`、`pages/hooks.vue` AI 配置表单（API Key 掩码/不回显），测试 mock OpenAI 兼容服务。
- 阶段 4A：`components/articles/article-ai-actions.vue`（或详情组件内动作）、`server/api/ai/summarize.post.ts` 或复用服务层（仅认证、按文章归属校验、超时/错误/输出长度限制）、`tests/e2e/article-ai.spec.ts`（mock 模型）；
- 阶段 4B（若选）：`components/hooks/rule-assistant.vue`、`server/api/ai/rule-draft.post.ts`（只返回草稿 JSON，不写库）、校验/预览/确认保存。
- 验收：无硬编码密钥、日志/接口脱敏、模型不可用有降级且可手动、生成内容/规则必须用户确认后保存、i18n/暗色/移动/a11y 符合阶段 1 规范；不自动触发下载/删除/Hook 启用。

## 3. S1.0 实施就绪计划：预检与 caomei-ui 1.9.0 基座

### 3.1 执行前置条件与用户确认项

1. **用户确认**：同意 S1.0 作为首个实施切片；同意将 `engines.node` 升到 `>=22` 并验证 CI/Docker 基座；
2. **用户确认**：同意精确锁定 `caomei-ui@1.9.0` 并新增 `@lucide/vue`（直接依赖），允许在实施任务中安装依赖/更新锁文件（本轮规划任务不安装）；
3. **用户确认**：阶段 1 初期采用“页面白名单共存”策略（新页面 caomei-ui，旧 PrimeVue 页面 S1.2/S1.3 替换，S1.4 移除）；不要求 S1.0 一次性重写全部页面；
4. **用户确认**：是否同步落地 §6 的 AI 基建最小变更（AGENTS 当前阶段、`docs/standards/ui.md`、`testing.md` 扩展、`ui-validator` 更新）；若暂缓，需接受 UI 验证口径暂由本方案约定。
5. **不依赖** 4 项决策中的旧库迁移/admin/AI 范围；**i18n 决策**在 S1.1 前确认即可（推荐项见 §2.2）。

### 3.2 文件级改动清单（S1.0）

| 文件 | 具体改动（实施任务执行） | 验收/注意 |
| :--- | :--- | :--- |
| `package.json` | `dependencies` 增加 `"caomei-ui": "1.9.0"`（精确锁定）、`"@lucide/vue": "^1.48.0"`（与 caomei-ui 1.9.0 依赖范围对齐）；`engines.node` 从 `>=20` 改为 `>=22`；**不动** `primevue`/`@primevue/*`（S1.4 移除） | `pnpm install` 后锁文件只新增必要解析；`caomei-ui` 解析 1.9.0；不引入工作区其他依赖升级 |
| `pnpm-lock.yaml` | 由实施任务安装生成并提交；核对无无关依赖大面积漂移 | `pnpm install --frozen-lockfile` 可复现 |
| `nuxt.config.ts` | `modules` 加入 `'caomei-ui/nuxt'`；新增 `caomeiUI: { prefix: 'Caomei', darkMode: 'class', injectStyles: true, theme: { primary: '#10b981' } }`；不手写第二个 `theme.css` 入口；按主题文档核对 `primary-solid` / `primary-foreground` 与暗色（可在实施时以 CSS token 覆盖补充） | `nuxt build` 通过；caomei-ui 组件自动导入 `Caomei*` 生效；主题基础层只注入一次 |
| `assets/css/main.css` | 建立 token 桥接，保留旧页面变量名：`--primary-color: var(--caomei-color-primary)`、`--background-color: var(--caomei-color-bg)`、`--surface-color: var(--caomei-color-bg-elevated)`、`--text-color: var(--caomei-color-text)`、`--text-color-secondary: var(--caomei-color-text-muted)`、`--border-color: var(--caomei-color-border)`；删除重复 `.dark` 颜色定义（由 `--caomei-*` 负责明暗）；保留 reset/滚动条/链接/过渡并按需清理 | 现有页面浅/深色变量不再硬编码冲突；具体 token 名以 1.9.0 `theme.css`/`theming.md` 为准；对比度验证 |
| `.github/workflows/test.yml` | 核实 `Setup Node.js@lts` 实际版本满足 `>=22`；必要时改为明确的 `node-version: '22'`（或项目选定 LTS） | CI 中 `pnpm install --frozen-lockfile`/lint/typecheck/build/test 全通过 |
| `Dockerfile` | 验证 `caomeiyouren/alpine-nodejs:latest` 实际 Node 版本 ≥22；不满足则明确固定到 Node 22+ tag；记录当前缺失 `scripts/minify-docker.mjs` 属阶段 3 交付风险（S1.0 不改 Docker 业务构建链，除非镜像验证需要） | 若本切片不跑 Docker，仅验证镜像版本并登记；阶段 3 必须修复 Docker 构建 |
| `plugins/primevue.ts` | **S1.0 不改**；旧页面继续用 PrimeVue | 新页面/新组件禁止 import PrimeVue；S1.4 再删 |
| 文档同步（实施时） | 如改 `AGENTS.md`/`docs/design/ui-framework.md`/`docs/standards/ui.md`/`testing.md`，按 §6 最小 AI 基建方案执行；`docs/usage.md` 记录 Node >=22 与 caomei-ui 1.9.0 基线 | 文档 lint/build 通过；本轮规划任务不改这些文件 |

### 3.3 实施步骤与命令（S1.0，供后续实现任务执行）

1. 创建独立任务分支/迭代（按仓库 git 规范；不 push）；确认工作区与基线。
2. 修改 `package.json`（依赖/engines）→ 安装依赖并检查 `pnpm-lock.yaml` 仅含预期变化（实施任务才执行安装）。
3. 修改 `nuxt.config.ts` 与 `assets/css/main.css`；运行 `pnpm lint`、`pnpm typecheck`、`pnpm test`、`pnpm build`。
4. 检查 CI/Docker Node 版本；必要时调整 `.github/workflows/test.yml` / `Dockerfile` 镜像版本并记录。
5. 真实浏览器/SSR 冒烟：
   - 启动 production/preview 或 dev 服务；用现有浏览器工具（Chrome DevTools/OpenChamber browser）访问 `/` 等现有页面，检查没有编译/hydration/控制台错误；
   - `evaluate_script` 读取 `getComputedStyle(document.documentElement)` 的 `--caomei-color-primary`/`--caomei-color-bg` 与项目 `--primary-color` 是否桥接生效；浅/深各一次；
   - 记录截图/命令输出到 `artifacts/ui-validation/`（gitignored）或任务报告。
6. 独立 Review Gate Pass 后本地提交（中文 Conventional Commit），不 push。

### 3.4 S1.0 验收标准

- `package.json`/锁文件解析 `caomei-ui@1.9.0` 与 `@lucide/vue`；`engines.node >=22` 且 CI/Docker Node 版本核对有证据；
- `pnpm lint`、`pnpm typecheck`、`pnpm test`、`pnpm build` 全部通过；
- 现有 PrimeVue 页面未被破坏（SSR/浏览器冒烟无新增错误）；`caomei-ui/theme.css` 只注入一次；token 桥接/浅深色计算样式有实测证据；
- 无业务逻辑/数据库/API 改动；切片可独立回滚；
- 独立 Review Gate Pass（含 diff 规模、依赖/锁文件、安全与文档检查）。

### 3.5 S1.0 回滚与风险

- **回滚**：单提交 revert 即可恢复 `package.json`/`pnpm-lock.yaml`/`nuxt.config.ts`/`assets/css/main.css`/CI 配置；无数据迁移/无 schema 变更；回滚后旧 PrimeVue 页面与测试恢复原状。
- **风险**：
  - `caomei-ui@1.9.0` 与 Nuxt 4.3.1 首次接入出现 SSR/样式构建问题：立即停在 S1.0，记录错误/上游问题；不继续 S1.1；可回滚本切片；
  - Node >=22 调整影响 CI/Docker：先确认 `lts/*` 与基础镜像；不满足时先解决再继续；
  - 旧 CSS 变量桥接导致现有页面颜色异常：保留旧变量别名并逐项计算样式验证；必要时保留 `.dark` 兼容别名回退；
  - 依赖安装导致锁文件无关漂移：手工恢复无关条目（参考下游升级记录），只保留必要解析变化。

## 4. S1.1 实施就绪计划：应用壳/登录注册/主题/i18n/a11y 基线

### 4.1 前置条件

- S1.0 通过并合入当前任务分支；
- 用户确认 §2.2 的 i18n 选项（推荐 A：`zh-CN` + `en-US`，`prefix_except_default`）；
- 用户确认 S1.1 引入 `@nuxtjs/i18n`（参考 `~10.7.0`）及 Playwright/axe devDependencies（实施任务安装，本规划不安装）；
- 确认最小 AI 基建是否随本切片落地（`docs/standards/testing.md`/`ui.md` 等）；若不做，按本方案验证矩阵执行并记录；旧 `pages/feeds|categories|articles` 暂保留 PrimeVue，直到 S1.2/S1.3 重做。

### 4.2 文件级改动清单（S1.1）

| 文件 | 具体改动（实施任务执行） | 验收/注意 |
| :--- | :--- | :--- |
| `package.json` / `pnpm-lock.yaml` | `dependencies` 增加 `@nuxtjs/i18n`（参考 `~10.7.0`；按实际 peer 解析 `vue-i18n`，下游 caomei-auth 为 `11.4.24`）；`devDependencies` 增加 `@playwright/test`（参考 `^1.66.0`）与 `@axe-core/playwright`（版本实施时确认/锁定）；新增脚本 `test:e2e`、`test:a11y`（或统一 `test:ui` 并在 `test.yml` 按需运行） | 不引入无关依赖升级；脚本可运行；Playwright 不进入生产依赖 |
| `nuxt.config.ts` | `modules` 增加 `'@nuxtjs/i18n'`；配置 `strategy: 'prefix_except_default'`、`defaultLocale: 'zh-CN'`、`locales` 来自 locale registry（`zh-CN`/`en-US`）、`detectBrowserLanguage`（cookie 优先、根路径检测）、懒加载词条模块、`baseUrl`（可选，SEO 不需要可留空/按环境变量）；`app.head.htmlAttrs.lang` 或运行时设置 | `pnpm build` 通过；默认中文根路径，英文 `/en-US/...`；SSR 语言属性正确 |
| `app.vue` | 根组件包裹 `CaomeiToastProvider` → `CaomeiConfirmDialog` → `CaomeiTooltipProvider` → `CaomeiConfigProvider`（locale 绑定 i18n locale）→ `NuxtLayout`；保留全局样式 | Provider 必须在后代调用方祖先；SSR 无跨请求状态泄漏；旧 PrimeVue `<Toast/>`/`<ConfirmDialog/>` 暂留布局至 S1.4 |
| `layouts/default.vue` | 重写为响应式应用壳：`LayoutAppHeader` + 桌面 `LayoutAppSidebar` + 移动抽屉/底部导航 + `<main id="main-content">` + `NuxtPage`；保留临时 PrimeVue `<Toast/>`/`<ConfirmDialog/>`（注释注明 S1.4 移除） | 1440/768/390 无横向溢出；语义 landmark；旧页面仍可渲染 |
| `layouts/auth.vue`（新增） | 登录/注册页居中布局（品牌/标题区 + 表单卡片），移动端单列；提供跳回首页/切换主题/语言入口 | 移动端与浅/深色截图通过 |
| `components/layout/app-header.vue` | 替换 PrimeVue 为 `CaomeiButton`（icon-only + `label`）、Lucide 图标；汉堡按钮、主题切换、语言切换、登录用户菜单/退出；`aria-label` 完整 | 键盘可达、图标按钮有可访问名；旧 `v-tooltip` 改 `CaomeiButton tooltip` 或 `CaomeiTooltip` |
| `components/layout/app-sidebar.vue` | `CaomeiButton`/导航链接 + Lucide 图标；桌面可折叠、移动端用 `CaomeiDrawer` 承载；导航项按真实页面（首页/订阅/分类/文章等，未实现页标 disabled/隐藏）；admin 分组按 `isAdmin` 条件显示（阶段 3 页面） | 当前页 `aria-current`/active 状态；移动端导航 ESC/焦点归还 |
| `components/layout/theme-toggle.vue` | 改为三态（浅色/深色/跟随系统）菜单/切换，使用 `CaomeiDropdownMenu` 或 `CaomeiButton` + 菜单；调用项目 `useTheme` | 三态可切换、图标+可访问名、持久化 |
| `components/layout/language-switcher.vue`（新增） | `zh-CN`/`en-US` 切换；调用 `useI18n`/`setLocale`（`prefix_except_default` 下 `setLocale` 切换路由/`localePath`）；保存语言 cookie；可薄封装 caomei-ui `LanguageSwitcher` | 无 raw key；切换后当前路由状态保留（或按路由策略跳转同页 `en-US` 等价路径）；可访问名完整 |
| `pages/login.vue`（新增） | `CaomeiForm`/`CaomeiFormItem`/`CaomeiInput`/`CaomeiPassword`/`CaomeiButton`/`CaomeiMessage`；`authClient.signIn.email`/`useAuth().signIn`；字段校验、错误提示、loading/禁用、`redirect` 回跳；主题/语言切换入口 | 登录成功回跳；错误不泄露敏感信息；键盘/读屏可用；e2e 覆盖 |
| `pages/register.vue`（新增） | 注册表单（name/email/password/确认密码）；`useAuth().signUp`；基础条件/密码校验；注册开关/错误映射；成功后自动登录或引导登录（按 Better-Auth 实际行为实现）；服务端注册限制说明 | 注册成功/重复邮箱/校验失败路径测试；不暴露内部错误/堆栈 |
| `pages/index.vue` | 临时/基础工作台壳：显示欢迎、当前用户、快捷入口（订阅/文章/设置）与占位卡片，使用 caomei-ui；完整工作台数据在 S1.3 完善 | 不再依赖 PrimeVue Card/Tag/Button；公开/登录后行为按 middleware |
| `composables/use-theme.ts` | 重写三态主题：`mode: 'light'\|'dark'\|'system'`、`isDark`、`setMode`、`toggleTheme`；持久化 cookie（建议 `ri-theme`）与 localStorage 兜底；SSR 安全初始读取、首帧前应用 `.dark`/`data-scheme="auto"`；监听 `matchMedia` | 刷新/SSR 无 FOUC；系统模式跟随；旧页面依赖 `isDark` 保持兼容或替换调用点 |
| `plugins/theme.client.ts`（新增，或等价首帧脚本） | 客户端首帧主题同步（读取 cookie/本地偏好并设置 `html` class/`data-scheme`）；如采用 `useHead` 内联脚本可替代 | 在 hydration 前生效；无 hydration mismatch 警告 |
| `composables/use-auth.ts` | 增加 `isAdmin = computed(() => user.value?.role === 'admin')`、错误规范化/加载状态；保留 `signIn/signUp/signOut` | 登录/登出后 `isAdmin` 正确；不把角色硬编码在页面 |
| `middleware/auth.ts`（新增） | 未登录访问受保护页面跳转登录并带 `redirect`（保留 locale 前缀）；登录态访问登录/注册允许改跳首页；不拦截公开页面 `/about` 等 | 直接访问 `/` `/feeds` 时正确跳转；登录后回跳 |
| `plugins/caomei-locale.ts`（新增） | 将当前 i18n locale 映射到 `CaomeiConfigProvider`；`zh-CN`/`en-US` 为预注册语言；为未来非预注册语言预留静态 loader/注册（1.9.0 支持运行期更新，仍尽量 Provider 渲染前完成）；不重复注入样式 | 切换语言时 caomei-ui 内建文案同步；SSR 不串请求 |
| `i18n/config/locale-registry.ts`（新增） | 语言注册表：`zh-CN`（默认/根路径）、`en-US`（`/en-US`）、nativeName、fallback、switchable；后续扩展入口 | 类型安全；与 `@nuxtjs/i18n` 配置同源 |
| `i18n/locales/{zh-CN,en-US}/{common,app,nav,auth,errors}.json`（新增） | 应用壳/认证/首页/通用错误词条；模块化按需加载；后续 S1.2/S1.3 加 `feeds`/`articles`/`admin` 等模块 | key parity 测试；无硬编码新增文案 |
| `assets/css/main.css` | 补基础排版/重置、`skip-link`、`focus-visible`、`color-scheme`、移动端基础间距；保持 token 桥接；不写 `@layer` 覆盖 caomei-ui | 对比度/焦点可见；移动端无溢出 |
| `playwright.config.ts`（新增） | Chromium；projects/视口 1440、768、390；`webServer` 启动 `pnpm dev` 或 `pnpm preview`（实施时选择稳定方式）；截图/跟踪输出目录 | `pnpm test:e2e` 可运行并生成报告 |
| `tests/e2e/auth-shell.spec.ts` / `tests/e2e/a11y-theme-i18n.spec.ts` | 登录/注册/退出/重定向、应用壳导航、三态主题、语言切换、移动端抽屉、无横向溢出、axe 扫描、截图（浅/深 × zh/en × 视口） | 关键页面通过；axe 无 serious/critical 或登记例外 |
| `tests/unit/composables/use-theme.test.ts` / `tests/unit/i18n/locale-registry.test.ts` | 主题三态/持久化/SSR 初始状态单测；locale registry 配置断言 | 定向单测通过 |

### 4.3 S1.1 实施步骤（供后续实现任务）

1. 确认 §2.2 i18n 选项与 S1.1 依赖安装授权；更新 `package.json` 并安装（实施任务）；写 `locale-registry.ts`、词条 JSON、`plugins/caomei-locale.ts`、`nuxt.config.ts` i18n 配置。
2. 改写 `composables/use-theme.ts`、 `plugins/theme.client.ts`、`assets/css/main.css`；确保 SSR 首帧无 FOUC。
3. 实现 `app.vue` Providers、`layouts/default.vue`、`layouts/auth.vue`、全部 `components/layout/*` 与语言切换；保留 PrimeVue legacy `<Toast/>`/`<ConfirmDialog/>` 至 S1.4。
4. 实现 `pages/login.vue`、`pages/register.vue`、`pages/index.vue` 基础壳、`middleware/auth.ts`、`composables/use-auth.ts` 扩展。
5. 添加 Playwright/axe 配置与测试；运行 `pnpm lint`/`typecheck`/`test`/`build`/`test:e2e`/`test:a11y`；启动真实浏览器验证桌面/移动、浅/深、zh/en、键盘与 axe，保存截图/计算样式证据到 `artifacts/ui-validation/`。
6. 独立 Review Gate Pass 后本地提交（不 push）。

### 4.4 S1.1 验收标准

- 应用壳与认证页完全使用 caomei-ui（无 PrimeVue 标签/图标类/`useToast` from primevue）；根 Provider Toast/Confirm/Tooltip/Config 正常工作；
- 登录、注册、退出、会话恢复、未登录重定向（返回 `redirect`）与登录态访问登录页行为正确；`isAdmin` 正确派生；
- `zh-CN`（根路径）与 `en-US`（`/en-US`）切换完整，无 raw key，caomei-ui 内建文案同步，`<html lang>` 正确；新增/重做页面无硬编码界面文案；
- 主题三态（浅/深/跟随系统）可切换/持久化，刷新/SSR 首帧无 FOUC，浅/深对比度与 token 设计一致；
- 1440/768/390 视口无横向溢出；移动导航/抽屉可打开关闭且焦点/ESC 正确；skip link/landmark/唯一 `h1`/图标按钮可访问名/表单 label 与错误关联/键盘操作通过；
- Playwright E2E 与 axe 基线通过（或严重问题全部修复），截图证据覆盖桌面/移动 × 浅/深 × zh/en；现有旧页面仍可被服务（未重做旧页面的 i18n/PrimeVue 残留登记为 S1.2/S1.3/S1.4 范围）；
- 全量静态/构建/测试/文档门禁通过；独立 Review Gate Pass。

### 4.5 S1.1 回滚与风险

- **回滚**：S1.1 为新增/改写文件集合，可按提交 revert 回到 S1.0 基线（旧 `pages/feeds|categories|articles` 与 `plugins/primevue.ts` 仍在，应用仍可运行）；数据库无 schema 变更。
- **风险**：i18n 路由/中间件重定向与 locale 前缀冲突 → 先保持公开页/旧页兼容，出现阻塞可将 S1.1 语言策略临时回退 `no_prefix` 或启用仅认证/壳层；主题 SSR 水合/FOUC → 首帧内联脚本 + cookie，必要时保留 `useTheme` 旧 API 兼容旧组件；Provider/SSR 状态 → Provider 放 `app.vue` 根层并验证 SSR 请求隔离；Playwright 环境/端口问题 → 固定预览端口与启动超时，失败时保留手工 Chrome DevTools 证据；caomei-ui 组件差异（Select 空值、Provider 错误、图标依赖）按 1.9.0 迁移文档处理，若出现上游 blocker 停在 S1.1 并记录，不引入第二 UI 库。

## 5. PrimeVue 共存白名单与现有 UI 差异（S1.0/S1.1 必须遵守）

| 规则/差异 | 做法 |
| :--- | :--- |
| 共存范围 | S1.0–S1.3：旧 `pages/feeds.vue`、`pages/categories.vue`、`pages/articles.vue`（及旧 `plugins/primevue.ts`）保留 PrimeVue；S1.1 新增/重写 `app.vue`、layout、认证页、首页新壳只用 caomei-ui；**同一页面不混用两套组件库** |
| PrimeVue 兼容保留 | S1.1 布局中暂时保留 PrimeVue `<Toast/>`/`<ConfirmDialog/>`（供旧页面使用），S1.4 删除；旧 `--primary-color` 等变量通过 token 桥接保留 |
| 移除条件（S1.4） | 全仓检索 `primevue`、`@primevue`、`pi pi-`、`<Dialog`、`<DataTable`/`<Column` 等零残留；删除 `plugins/primevue.ts` 与 PrimeVue 依赖/锁条目；更新 `docs/design/ui-framework.md` |
| Select `null` 选项 | 1.9.0 仍不渲染 `null`/`undefined` 选项：筛选/分类“全部/未分类”使用 `''` 哨兵 + `allowEmptyValue`，提交/查询前映射回 `null`；`required` 1.9.0 可用，`allowEmptyValue` 下提交前校验 |
| Dialog `maximizable` | 1.9.0 已支持，文章详情 PrimeVue `:maximizable="true"` 可直接映射；宽度用 `--caomei-dialog-width`/size，不写 inline `:style` |
| DataTable | 无 `<Column>`/`size`；用 `columns`+`#cell-{key}`；`lazy` 必填 `rowKey`、`totalRecords`、1 基 `page`、`manualSorting`；移动端卡片列表 |
| Toast/Confirm | 根 `CaomeiToastProvider`/`CaomeiConfirmDialog`，`useToast().show`、`useConfirm().confirm` Promise；Provider 必须在调用方祖先 |
| 图标 | `@lucide/vue` 直接依赖；`CaomeiButton #icon`/`CaomeiIcon`；纯图标按钮 `iconOnly`+`label`；清 `pi pi-*` |
| i18n | `@nuxtjs/i18n` + `CaomeiConfigProvider`；`zh-CN`/`en-US` 预注册；`registerLocale` 1.9.0 运行期响应但仍建议渲染前 `await` |
| 主题 | `--caomei-*` + 项目 `--ri-*`/旧变量桥接；不写 `@layer` 覆盖；`--caomei-z-global: 2000` 用于应用级常驻浮层（1.9.0） |

## 6. AI 基建与测试/验证矩阵（实施阶段口径）

- **AI 基建评估维持最小方案**（详见四阶段方案 §6）：不需要另起体系；实施阶段（方案确认后）最小更新 `AGENTS.md` 当前阶段与链接、`docs/standards/ui.md`（新）、`docs/standards/testing.md`（UI/E2E/axe 章节）、`docs/standards/index.md` 入口、`.github/skills/ui-validator/SKILL.md`（Playwright/axe 证据 + 跨平台），并沿用 `code-quality-auditor`/`code-auditor` 作为独立 Review Gate；**本轮不修改上述文件**。
- **S1.0 验证**：`pnpm lint`、`pnpm typecheck`、`pnpm test`、`pnpm build`；Node/CI/Docker 版本核对证据；浏览器/SSR 冒烟（现有页面渲染、计算样式 token 桥接、浅/深）；`pnpm lint:md`/`docs:build`（如改文档）；独立 Review Gate。
- **S1.1 验证**：上述静态/构建/单测 + `pnpm test:e2e`、`pnpm test:a11y`；Playwright 覆盖视口 1440/768/390、浅/深、zh-CN/en-US；截图/几何断言（无横向溢出、移动抽屉、Provider 交互）；axe 无 serious/critical 或登记例外；i18n raw key/硬编码检查；独立 Review Gate。
- **证据路径**：代码/测试提交；浏览器截图与命令输出保存在 `artifacts/ui-validation/<date>/`（gitignored）；Review Gate 记录保存 `artifacts/review-gate/<date>-<scope>.md`（gitignored）。

## 7. 待用户确认项（汇总）

1. 确认 4 项决策推荐（或选择备选）：旧库迁移/URL/API（推荐 A）、i18n（推荐 A）、admin/demo（推荐 A）、AI 范围（推荐 A/C 可选）。
2. 确认 S1.0 实施前置：Node `>=22` 升级与 CI/Docker 验证；精确锁定 `caomei-ui@1.9.0` + `@lucide/vue` 依赖安装授权；页面白名单共存策略。
3. 确认 S1.1 实施前置：i18n 选项与 `@nuxtjs/i18n` 依赖；Playwright/axe devDependencies；是否同步落地 §6 最小 AI 基建（AGENTS/standards/skills 文档更新）。
4. 确认后另开实施任务按 S1.0 → S1.1 推进（本规划任务不实现、不安装依赖、不改运行代码）。

## 8. 证据索引

- Git：`git log -1` => `d5c2e6f`（2026-12-20）；`git status --porcelain` 空；`git branch -vv` 无 upstream；`git ls-remote origin` 无输出。
- 本仓库代码：`package.json`、`nuxt.config.ts`、`plugins/primevue.ts`、`layouts/default.vue`、`app.vue`、`pages/{feeds,categories,articles,index}.vue`、`composables/{use-theme,use-auth}.ts`、`lib/auth.ts`、`lib/auth-client.ts`、`server/entities/base-entity.ts`、`server/api/**`、`server/schemas/rss.ts`、`docs/plan/*`、`docs/design/ui-framework.md`、`docs/standards/testing.md`、`AGENTS.md`、`Dockerfile`、`.github/workflows/test.yml`。
- 旧版参考：`/root/projects/rss-impact-server/src/main.ts:61`（global prefix `/api`）、`src/controllers/custom-query/custom-query.controller.ts:65,77`（`custom-query` + `rss/:id`）、`src/controllers/feed/feed.controller.ts`（OPML/quickCreate 参考）、`src/db/models/*`。
- caomei-ui 1.9.0：`/root/projects/caomei-ui/CHANGELOG.md`、`docs/release-notes/1.9.0-upgrade.md`、`docs/guide/primevue-migration.md`、`docs/components/{select,dialog,data-table,toast,composables}.md`、`docs/design/theming.md`、`package.json`。
- 下游参考版本：`/root/projects/caomei-auth/package.json`（`@nuxtjs/i18n 10.7.0`、`vue-i18n 11.4.24`、`@playwright/test 1.65.1`）、`/root/projects/momei/package.json`（`@nuxtjs/i18n ~10.7.0`、`@playwright/test ^1.66.0`、`@lucide/vue ^1.94.0`）。
