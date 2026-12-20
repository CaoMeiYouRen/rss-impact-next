# RSS Impact Next UI/UX 与 caomei-ui 迁移方案（草案，2026-12-20）

> **状态：方向已由用户采纳（2026-12-20），具体实施方案待确认，未立项执行。** 用户已采纳 4 阶段顺序与“先引入 caomei-ui 1.9.0，再逐步推进 UI 重构”的方向；更细的切片、文件映射与验收方案见 [四阶段实施方案（草案）](../../plan/drafts/2026-12-20-caomei-ui-1.9.0-four-stage-implementation-plan.md)。本文件只用于用户审查与后续实现依据：未写入可执行实施任务（仅在 `todo.md` 登记前置确认项）、未修改 `roadmap.md` 现行阶段状态、未修改运行代码。
>
> **关联**：[决策细化与 S1.0/S1.1 实施就绪计划（2026-12-21）](../../plan/drafts/2026-12-21-decision-options-and-s1-implementation-ready-plan.md)、[四阶段实施方案（草案）](../../plan/drafts/2026-12-20-caomei-ui-1.9.0-four-stage-implementation-plan.md)、[新定位规划候选](../../plan/drafts/2026-12-20-repositioning-next-phase-candidates.md)、[UI 框架设计（现状，仍为 PrimeVue 口径）](../ui-framework.md)、[迁移方案](../../plan/migration.md)、[旧版功能分析](../../plan/migration.md#_3-旧版能力清单)。

## 0. 结论摘要

- **目标**：把 `rss-impact-next` 从“管理后台式 PrimeVue CRUD 骨架”改造成承接旧版能力的**面向终端用户的现代全站应用**；管理功能保留但仅管理员可见。
- **组件库**：`caomei-ui@1.9.0` 为唯一基础组件库，精确锁定版本；在阶段 1 先接入 1.9.0 并按页面白名单逐步替换现有 3 个 CRUD 页 + 布局，阶段 1 收口时移除 PrimeVue（短期允许按页面隔离的共存，不做长期双库）。当前仅约 74 个 PrimeVue 组件标签、24 处 toast 调用，迁移成本处于最低窗口。
- **必须避免的坑（来自 caomei-ui 1.9.0 迁移文档 / 升级指南与下游 1.8.0 记录）**：`Select` / `MultiSelect` 不渲染 `null`/`undefined` 选项值；“全部/未分类”用 `''` + `allowEmptyValue` 并在 API 边界映射回 `null`；`Select`/`AutoComplete` 1.9.0 新增 `required` 可与 FormItem 插槽绑定；`Dialog` 1.9.0 支持 `maximizable`，宽度用 `--caomei-dialog-width` 而非 inline style；`DataTable` 无 `<Column>`/`size`，改用 `columns` + `#cell-{key}` + `lazy/manualSorting/rowKey`；`Toast`/`ConfirmDialog` 需要在根部放 Provider 并显式 import composable；`FormItem` 间距用 `--caomei-form-item-message-gap` 且不写负 margin；1.8.0 起自动浮层堆栈、1.9.0 新增 `--caomei-z-global: 2000` 供应用级常驻浮层；1.9.0 已修复 MultiSelect 宽度根默认声明问题；`registerLocale()` 1.9.0 支持运行期更新但仍建议渲染前 `await` 注册；图标改用 `@lucide/vue` 组件并直接声明依赖；Node `>=22`。
- **体验基线**：移动优先（390/768/桌面）、`zh-CN` + `en-US` i18n、浅色/深色/跟随系统无闪烁、WCAG 2.1 AA a11y、空/加载/错误三态、结构化 CRUD 表单与阅读体验；阶段 1（候选）起建立浏览器视觉/交互/a11y 测试基线。
- **管理端**：`/admin/users`、`/admin/system`、`/admin/daily-count` 仅管理员可见与可访问（路由 middleware + 服务端 `requireAdmin` 双层）；普通用户页面严格按用户隔离（管理员是否可看全量数据见 [决策细化文档 §2.3 决策 ③](../../plan/drafts/2026-12-21-decision-options-and-s1-implementation-ready-plan.md)）。

## 1. 设计目标与原则

1. **承接优先**：页面范围以旧版 18 个页面与能力清单为基线，不为“竞争”新增通用 RSS 发现/推荐/社交/工作流功能。
2. **阅读与管理并重**：普通用户路径围绕“订阅 → 文章阅读 →（可选）Hook/查询自动化”设计；不把 Avue 式后台 CRUD 直接搬到前台。
3. **简单、清晰、可操作**：每页一个明确主操作；表单就近校验与解释；危险操作二次确认；失败提供原因与重试；不默认暴露 JSON。
4. **移动优先 + 可访问**：390px 起点设计，桌面增强；键盘、读屏、触屏、浅/深色均视为一等体验。
5. **组件与样式解耦**：只用 `caomei-ui` 组件 + `--caomei-*` 语义 token + 项目 token/SCSS(BEM)；不引入 Tailwind/UnoCSS。
6. **可验证**：每个阶段用真实浏览器验证（桌面/移动、浅/深、键盘/axe、i18n 切换），不以“构建通过”替代 UI 验收。

## 2. 现状问题（2026-12-20）

| 方面 | 现状 | 问题 |
| :--- | :--- | :--- |
| 页面数量 | `pages/` 仅 index/feeds/categories/articles/about；无登录/注册/个人中心/管理端/Hook/自定义查询等 | 无法承接旧版完整使用路径，首页还是健康检查+API 列表 |
| 组件库 | PrimeVue 4.5.4 + Aura；`plugins/primevue.ts` 仅注册 5 个组件 + 1 个 `tooltip` 指令，页面使用的 DataTable/Column/Dialog/Select 等未注册；`primeicons` 未声明；`@primevue/auto-import-resolver` 闲置 | 页面交互/图标存在不可用风险；与新版 caomei-ui 1.9.0 方向冲突 |
| 样式/主题 | `assets/css/main.css` 自定义少量 `--primary-color` 等变量；`useTheme` 仅 light/dark 两态、`onMounted` 初始化 | 无 token 体系、无暗色/系统三态、可能首屏闪烁；未接 caomei-ui 主题 |
| 移动端 | 只有 3 个页面简单媒体查询；表格横向溢出风险；无移动导航 | 端到端移动体验未设计/未验证 |
| i18n | 无 `@nuxtjs/i18n`，全部文案硬编码中文 | 无法切换语言，错误提示/表单/页面文案耦合 |
| a11y | 无 skip link/landmark 规范、图标按钮多无 `label`、无表单错误关联/焦点管理/对比度检查 | 未达到基础无障碍要求 |
| CRUD 体验 | 对话框内简单字段、无字段说明/错误关联、删除无确认、无空/错误/骨架屏、toast 调用分散 | “生硬、编辑体验不好”；与旧版 Avue 一致的问题未改善 |
| 测试 | 仅服务端 API/单元测试 11 个文件；无 Playwright/浏览器/视觉/a11y 基线 | UI 改动缺少回归保护 |

## 3. 信息架构与页面地图（候选）

### 3.1 路由与角色

| 新路由（规划） | 页面/用途 | 旧版路由 | 可见角色 | 候选阶段 |
| :--- | :--- | :--- | :--- | :---: |
| `/login` | 登录（Email/Password，OIDC 入口预留） | `/login` | 公开 | 阶段 1 |
| `/register` | 注册（受注册开关配置控制） | `/register` | 公开 | 阶段 1 |
| `/` | 用户工作台（未读/最近文章/快捷入口/状态概览） | `/` | 登录用户 | 阶段 1 |
| `/feeds` | 订阅管理（列表/快速添加/新建编辑/OPML 导入导出） | `/feed` | 登录用户 | 阶段 1 |
| `/categories` | 分类管理（新建/编辑/删除/订阅数） | `/category` | 登录用户 | 阶段 1 |
| `/articles` | 文章列表 + 阅读详情（筛选/批量已读/删除/原文） | `/article` | 登录用户 | 阶段 1 |
| `/personal` | 个人中心（资料/改密/API Token/偏好） | `/personal` | 登录用户 | 阶段 1（基础）/阶段 3 补齐 |
| `/proxy-configs` | 代理配置（已有 API） | `/proxy-config` | 登录用户 | 阶段 1 末或阶段 2 初 |
| `/hooks` | Hook 管理（6 类结构化编辑/过滤规则/关联订阅） | `/hook` | 登录用户 | 阶段 2 |
| `/custom-queries` | 自定义查询（条件/格式/URL/key/AI 开关） | `/custom-query` | 登录用户 | 阶段 2 |
| `/resources` | 资源管理（下载文件/筛选/预览/删除） | `/resource` | 登录用户 | 阶段 2 |
| `/hook-logs` | Webhook/通知日志（筛选/详情/分页） | `/webhook-log` | 登录用户 | 阶段 2 |
| `/admin/users` | 用户管理 | `/admin/user` | **仅 admin** | 阶段 3 |
| `/admin/system` | 系统信息/数据库/危险操作 | `/admin/system` | **仅 admin** | 阶段 3 |
| `/admin/daily-count` | 日统计（表格/图表/重新统计） | `/admin/daily-count` | **仅 admin** | 阶段 3 |
| `/about`、`/docs`、404 | 关于/文档/404 | 同名 | 公开 | 阶段 1/3 按需 |

- 旧路由统一通过服务端/客户端重定向到新路由（保留旧书签可用）；`/api/custom-query/rss/:id?key=` 不在此表，作为外部 RSS 订阅契约保留（见主规划草案技术方案）。
- 导航：桌面左侧栏（可折叠），移动端抽屉/底部导航（`CaomeiDrawer`/`CaomeiNavBar` 或 `CaomeiActionSheet` 承载更多菜单）；管理员导航分组仅对 `role=admin` 显示。
- 页面标题/面包屑/空态/错误态统一：页面头部用 `CaomeiPageHeader` 模式；错误提供重试；空态提供解释+主操作；列表加载 >300ms 用 `CaomeiSkeleton`。

### 3.2 布局与主题

- 布局层级：`layouts/default.vue`（认证后主壳：侧栏/顶栏/主内容）与 `layouts/auth.vue`（登录/注册居中布局，可选）；`/admin/**` 可复用主壳 + 管理端导航分组或 `layouts/admin.vue`。
- 断点：移动 `<768px`、平板 `768–1023px`、桌面 `≥1024px`；桌面内容区 `min-width: 0` 防表格撑破；页面根节点 `width: 100%` 不自缩。
- 主题 token：以 `--caomei-*` 语义 token 为基础，项目自定义色板映射为少量 `--ri-*`（或直接覆盖 `--caomei-color-primary` 等，需按 caomei-ui 主题文档实现），不再散落硬编码色值；适配浅色/深色/跟随系统与对比度要求。

## 4. 关键体验流程与 CRUD 体验方案

### 4.1 认证与个人中心

- 登录：邮箱+密码，字段级错误提示（`aria-describedby`/`aria-invalid`）、密码可见切换（`CaomeiPassword`）、提交 loading/禁用、失败原因（不泄露账号是否存在）、成功后跳转 `redirect` 参数或 `/`；OIDC 入口在阶段 3 按配置显示。
- 注册：按后端返回的注册开关动态展示；邮箱/密码/昵称（映射旧 username）、密码强度提示；成功后自动登录或引导登录（实现时按 better-auth 行为）。
- 个人中心：资料编辑（名称/邮箱）、修改密码（旧密码/新密码/确认）、API Token（若保留旧 accessToken 兼容，阶段 3）、语言/主题偏好入口；demo 模式限制按决策细化文档 §2.3 决策 ③。

### 4.2 订阅管理 `/feeds`

- 列表：桌面 `CaomeiDataTable`（标题/图标、URL、分类、频率、状态、启用开关、操作），移动端卡片列表；行内操作需有可访问名/文字提示；支持按分类/状态/关键词筛选与分页；空态引导“添加订阅/导入 OPML”。
- 快速添加：URL 输入 → 服务端解析预览（标题/描述/图标/最新条目数，复用/新增 quickCreate API）→ 补充分类/cron/启用/全文等后保存；重复 URL 冲突提示；失败可重试。
- 新建/编辑抽屉（`CaomeiDrawer` 或 `CaomeiDialog`）：字段分组（基本信息、抓取设置、分类/代理、Hook/自定义查询关联——阶段 2 启用）；`CaomeiSelect` 分类“未分类”使用哨兵值/`showClear` 语义，不使用 `null` 选项值；`CaomeiSwitch` 启用/全文；校验错误就近显示；保存 loading/防重复提交。
- 操作：启用/停用即时切换失败回滚；手动刷新显示新增/跳过/失败结果 Toast；删除使用 `useConfirm` 危险确认（说明级联影响）；错误状态（`lastErrorMessage`）可悬停/点击查看。
- OPML：导入（`CaomeiFileUpload` 或原生文件选择）上传 `.xml/.opml` → 预览分类/订阅数量与重复项 → 确认导入 → 结果报告（成功/跳过/失败）；导出为文件下载并提示成功/失败；限制文件大小与类型（服务端同样校验）。

### 4.3 分类管理 `/categories`

- 卡片/紧凑列表展示名称、描述、订阅数量、操作；新建/编辑用对话框/抽屉；名称必填与重名校验；删除前提示关联订阅处理（旧版订阅变未分类/`null`），危险确认；空态引导添加。

### 4.4 文章阅读 `/articles`

- 列表：支持列表/卡片视图（可选切换）；筛选（订阅源/分类、已读未读、关键词、时间范围可选）；移动端筛选折叠到抽屉/`ActionSheet`；支持分页或滚动加载（`CaomeiInfiniteScroll`/`CaomeiPaginator`，避免一次性渲染大量文章）；批量已读/未读/删除。
- 阅读：详情使用抽屉（桌面）或独立页/全屏（移动端），正文经服务端 DOMPurify 清洗；标题/作者/时间/分类/订阅源/原文链接；上一/下一篇或返回列表；打开详情自动标已读，可手动切换；加载骨架；无正文提示；图片自适应、代码块横向滚动、长 URL 换行；阅读区宽度与行高按设计规范（窄屏左右留白 ≥1rem）。
- 状态：未读点/标签不只靠颜色（配文字/可访问名）；删除确认；空/加载/错误态；支持 J/K 快捷键作为后续增强（不阻塞首期）。

### 4.5 Hook 管理 `/hooks`（阶段 2）

- 列表：名称、类型（`CaomeiTag` 带文字）、关联订阅数/代理、反转状态、操作；筛选按类型/搜索；空态引导创建。
- 编辑表单（取代旧版动态 Avue JSON 表单）：先选类型（6 类），再显示该类型结构化字段与说明：
  - notification：推送类型（push-all-in-one 渠道）、渠道配置（密钥字段脱敏/不回显明文）、附加参数、合并推送/markdown/纯文本/仅总结/AI 总结开关、最大长度、远程推送（开关+地址+forward key）。
  - webhook：URL、方法、query、data、headers、timeout；高级 JSON 模式可选但默认表单化；请求体模板说明与示例。
  - download：后缀正则、跳过 MD5、timeout。
  - bitTorrent：qBittorrent 地址/用户名/密码/下载路径、最大体积、最小磁盘空间、自动删除；密码字段不回显明文。
  - aiSummary：类型（OpenAI 兼容）、动作（总结/生成分类）、API Key（脱敏）、模型、API 地址、prompt、timeout、temperature、上下文/token、响应格式、最小正文长度、仅总结为空、分段、包含标题、输出格式。
  - regular：正文正则与替换内容，提供输入样例校验/提示。
- 规则区域：filter（保留条件：limit、time、link/title/content/summary/author/categories/enclosure*、附件体积）与 filterout（排除条件）用可折叠分区/标签化表单展示，字段说明与正则提示；支持示例匹配预览（候选增强）。
- 反转触发开关；代理选择；关联订阅多选（`CaomeiMultiSelect`，大数据量需搜索 `CaomeiAutoComplete`/分页）。
- 测试/保存：保存校验（Zod 与旧配置兼容）；危险操作确认；阶段 4 可加入自然语言规则草稿辅助（预览确认）。

### 4.6 自定义查询 `/custom-queries`（阶段 2）

- 列表：名称、范围、格式、AI 开关、访问 URL（复制按钮/二维码可选）、操作；空态引导创建。
- 编辑：name、scope（全部/指定分类/指定订阅）联动显示分类/订阅多选（哨兵值/清除语义）、输出格式（RSS 2.0/Atom/JSON Feed）、useAiSummary/appendAiSummary 开关、filter/filterout 同 Hook；保存后生成 URL 并一键复制；提示 key 泄露风险与重置（若旧版支持修改 key，需在阶段 2 明确）。
- 输出 URL 使用兼容路径；页面展示绝对 URL 时依据 `BETTER_AUTH_URL`/公共基础地址。

### 4.7 代理/资源/日志页面（阶段 1 末～阶段 2）

- ProxyConfig：列表名称/URL、新建/编辑/删除、格式校验（http/https/socks/socks5）与说明（内网代理安全开关）；移动端卡片。
- Resource：列表（缩略图/名/大小/类型/状态/时间）、筛选、预览/下载/删除（确认并提示文件删除），分页。
- Hook/Webhook 日志：列表筛选（类型/状态/订阅/Hook/时间）、详情抽屉（状态码/状态文本/响应摘要/关联文章/重试信息），敏感字段脱敏；分页。

### 4.8 管理员页面（阶段 3）

- `/admin/users`：用户列表（搜索/角色筛选/分页）、新建/编辑（角色、邮箱、密码可选重置、状态）、删除/禁用（旧版无禁用字段时按旧能力实现，不虚构）、权限限制：非 admin 不显示导航且直接访问被 middleware + 服务端拒绝；移动端卡片化。
- `/admin/system`：数据库信息（类型/大小/表/索引数量，`CaomeiDescriptions`）、系统信息（OS/内存/Node 等）、SQLite vacuum、禁用空订阅（仅满足条件时显示，使用危险确认）；危险操作结果 Toast 与刷新。
- `/admin/daily-count`：日期范围/天数选择、统计表格与图表（可选 `CaomeiChart`，需要兼容 `echarts`/`vue-echarts` optional peer，不强行引入）、重新统计危险确认与结果刷新；移动端表格转卡片或横向滚动容器。
- 管理端视觉与普通端共用设计系统，不另起后台风格；编辑/新建使用同样的表单校验与错误体验。

## 5. caomei-ui 1.9.0 迁移策略与组件覆盖评估

### 5.1 版本与接入基线

| 项 | 结论 |
| :--- | :--- |
| 目标版本 | `caomei-ui` **1.9.0**（2026-12-20 发布；1.9.0 无破坏性 API，含默认外观/焦点/浮层/文档变化，详见上游 1.9.0 升级指南与 PrimeVue 迁移页）；迁移期精确锁定 `1.9.0`，升级按上游 CHANGELOG 与升级指南逐项复核 |
| Node / Vue | `caomei-ui` 1.9.0 要求 Node `>=22`、Vue `>=3.5.22`；本项目需将 `engines.node` 与 CI/Docker 镜像对齐到 ≥22；Vue 3.5.x 当前满足 |
| 接入方式 | `nuxt.config.ts` 增加 `modules: ['caomei-ui/nuxt']`，`caomeiUI: { prefix: 'Caomei', darkMode: 'class', injectStyles: true }`；不手写第二个样式入口；先按页面白名单与 PrimeVue 共存，阶段 1 收口时移除 `plugins/primevue.ts` 与 PrimeVue 依赖 |
| 图标 | 使用 `@lucide/vue` 组件（需在项目直接声明依赖，满足 pnpm 严格解析，与 caomei-ui 1.9.0 的 `^1.48.0` 依赖范围对齐）；用 `CaomeiButton` `#icon` 插槽或 `CaomeiIcon`；全量清除 `pi pi-*` 与 PrimeVue 图标类；不再引入 `primeicons` |
| 样式 | SCSS/BEM + CSS variables；只走 `--caomei-*` token 或未分层覆盖；不写 `@layer` 内覆盖 caomei-ui 同名声明（会被压制，来自 momei 经验）；覆盖 token 优先写在 `html:root` / `html:root.dark` 或与预设同元素 |
| composable | 显式从 `caomei-ui` import `useToast` / `useConfirm` / `useTheme`（避免自动导入歧义与下游约定）；根布局放置 `CaomeiToastProvider`、`CaomeiConfirmDialog`、`CaomeiTooltipProvider`、`CaomeiConfigProvider` 一次 |
| 文案 | `CaomeiConfigProvider` + `plugins/caomei-locale.ts`：`zh-CN`/`en-US` 预注册，其他语言用 `caomei-ui/locale/<code>` 子路径注册；1.9.0 `registerLocale()` 支持运行期更新已创建 provider 与 `LanguageSwitcher`，但仍建议在 Provider 渲染前 `await` 注册以避免首帧回落；首期仅 zh-CN/en-US |
| 迁移方式 | 现有 UI 很小且不完整：先接入 1.9.0 基座与主题，按“登录/应用壳 → /feeds → 分类/文章/首页/代理 → 清理 PrimeVue”的页面白名单逐步替换，不为旧页面建长期桥接层；新页面直接基于 caomei-ui 编写；阶段 1 收口时 PrimeVue 依赖清零并加残留检查 |

### 5.2 1.9.0 迁移文档与下游适配经验清单（必须在接线时逐项核对）

- **浮层堆栈与全局层**：1.8.0 起 Dialog/Drawer/ConfirmDialog 按打开顺序自动分层（第 2 层 1100/1101 起），Toast/Image 顶层；1.9.0 新增 `--caomei-z-global: 2000` 供应用级常驻浮层位于自动模态堆栈之上（累计层号 ≤9 的边界见上游设计规范）。不要为“浮层遮挡”手写 `z-index`，除非作为有记录的例外；嵌套弹窗/Toast/全局浮层需真实浏览器验证。
- **焦点表达**：1.8.0 起文本录入控件改为中性边框加深 + 中性微光（不再品牌色焦点框）；若有自定义 `--caomei-focus-ring-color` / `--caomei-focus-glow`，按设计确认是否保留；视觉基线按 1.8.0+ 预期建立。
- **FormItem 间距**：1.8.0 拆开 label/message 间距并新增 `--caomei-form-item-label-gap` / `--caomei-form-item-message-gap`；旧项目用负 margin 压缩错误提示的桥接会变成反向溢出（caomei-auth 实证），本仓库新项目不要写负 margin 补偿。
- **Select/MultiSelect/AutoComplete**：选项值必须是字符串或数字；`null`/`undefined`/布尔/空串（默认）选项不渲染/告警——本项目“全部订阅源/全部状态/未分类”等必须改为 `''` 哨兵 + `allowEmptyValue`（模型未选择为 `null`），在 API 边界把 `''` 映射回 `null`；`Select`/`AutoComplete` 1.9.0 新增 `required` 与 `aria-required`（`allowEmptyValue` 下原生校验不生效，需提交前校验）；表单内控件全宽只需覆盖 `--caomei-select-max-width`（1.9.0 已移除 `--caomei-multi-select-max-width` 根/触摸派生声明，MultiSelect 直接继承；1.8.0 的双变量临时写法可按需移除）。
- **Dialog**：`v-model:visible`→`v-model:open`，`header`→`title`；宽度用 `size` / `breakpoints` 或 CSS 钩子 `--caomei-dialog-width`，**不要** inline `:style="{width}"`（会压过 breakpoints 使窄屏失效，dependfix checklist）；1.9.0 新增 `maximizable` / `maximizeLabel` / `restoreLabel` 与 `maximize` / `unmaximize` 事件，PrimeVue 的 `:maximizable="true"` 可直接映射；头部新增 `.caomei-dialog__actions` 包裹层，避免依赖旧直接子选择器。
- **DataTable**：没有 `<Column>` 子组件与模板 `#body="{data}"`；用 `data` + `columns`（`key/header/accessor/cell/width/minWidth/align/sortable/frozen`）+ `#cell-{key}` 插槽；无 `size` prop，密度用 `--caomei-data-table-cell-padding-*` token；1.9.0 新增 `tableStyle` prop 绑定内层 `<table>`；服务端分页用 `lazy` + `totalRecords` + 受控 `page`（1 基）+ 必填 `rowKey`；服务端排序显式 `manualSorting`；客户端/服务端分页与全选语义注意 `selectAllScope`（默认当前页）；`selection` 受控时要在 `update:selection` 回写。
- **Paginator**：单独使用或交给 DataTable；`first`(0 基) → `page`(1 基)，`rows`→`itemsPerPage`，`totalRecords`→`total`；空表不渲染分页（`total > 0` 条件）。
- **Toast/Confirm**：根布局放 `CaomeiToastProvider` / `CaomeiConfirmDialog`，后代使用 `useToast().show({ title, description, tone, duration })`（`severity`→`tone`：`warn`→`warning`、`error`→`danger`、`info`→`primary`、`secondary`→`neutral`）；`useConfirm().confirm({ title, description, tone: 'danger', confirmLabel, cancelLabel })` 返回 `Promise<boolean>`，不用旧回调 `require`；Provider 必须在调用方祖先，否则运行时报错。
- **Input/Textarea/Switch/Tag**：`InputText`→`CaomeiInput`（`@keyup.enter`→`@enter`；默认 100% 宽）；`Textarea`→`CaomeiTextarea`；`InputSwitch`→`CaomeiSwitch`；`Tag` 的 `value`→默认插槽、`severity`→`tone`（有损近似，`info`→`primary`）；`Button` 的 `text`→`variant="ghost"`、`outlined`→`variant="secondary"`、`severity`→`tone`、纯图标按钮必须 `iconOnly` + `label`。
- **Card/Tooltip**：`Card` 的 `#content`→默认插槽；`v-tooltip`→`CaomeiTooltip` 组合或 `CaomeiButton tooltip`（1.8+ 已有内建提示与 24px 命中区）；不要同时依赖原生 `title` 与内建 tooltip 双显。
- **Node/图标依赖**：Node `>=22` 先升级；`@lucide/vue` 在消费方 `package.json` 直接声明，不依赖传递安装。

### 5.3 现有 PrimeVue 用法 → caomei-ui 映射（迁移清单）

| 现有用法（数量） | caomei-ui 替代 | 改写要点 / 风险 |
| :--- | :--- | :--- |
| `useToast().add`（24 处）+ `<Toast>` | `useToast().show` + `<CaomeiToastProvider>` | `severity/summary/detail/life` → `tone/title/description/duration`；根布局 Provider |
| `<Button>`（21 处，`icon="pi pi-*"`） | `<CaomeiButton>` | Lucide 图标组件；`text`→`ghost`；`severity`→`tone`；图标按钮 `iconOnly`+`label` |
| `<DataTable>` + `<Column>`（3 表 / 18 列） | `<CaomeiDataTable :data :columns>` + `#cell-{key}` | 全部列定义重写；`value`→`data`；`striped-rows`→`striped`；`loading` 支持；无 `size`；加 `rowKey`；分页迁移到 `lazy`/内置 paginator |
| `<Dialog>`（3 处） | `<CaomeiDialog>` | `visible`→`open`、`header`→`title`、宽度 token/size；1.9.0 支持 `maximizable`，文章详情可直接映射 `:maximizable="true"` |
| `<Select>`（4 处） | `<CaomeiSelect>` | `option-label/value`→`optionLabel/optionValue`；**空值选项改 `''` 哨兵 + `allowEmptyValue`**（API 边界转 `null`）；`required` 可用（1.9.0）；全宽覆盖 `--caomei-select-max-width` |
| `<InputText>`（4 处）/ `<Textarea>`（1 处） | `<CaomeiInput>` / `<CaomeiTextarea>` | `@keyup.enter`→`@enter`；默认全宽；错误态 `invalid` |
| `<InputSwitch>`（3 处） | `<CaomeiSwitch>` | `v-model` 布尔；`change` 载荷为布尔（非原生事件） |
| `<Tag>`（9 处） | `<CaomeiTag>` | `value` 改插槽；`severity`→`tone` |
| `<InputText>` / `Select` / `Paginator` / `ProgressSpinner` / `Card` / `ConfirmDialog` | `CaomeiInput/Select/Paginator/ProgressSpinner/Card/ConfirmDialog` | `Paginator` 1 基 page；`ConfirmDialog` Promise API；`Card` 默认插槽；`ProgressSpinner` size 档位/token |
| `v-tooltip`（1 处） | `CaomeiTooltip` 或 `CaomeiButton tooltip` | 声明式，无指令 |

### 5.4 新页面所需组件覆盖核对（caomei-ui 1.9.0）

现有组件目录已覆盖本方案所需基础件（106 个组件目录），关键对应如下：

| 场景 | 可用组件 | 备注 / 需自建或适配 |
| :--- | :--- | :--- |
| 布局/导航 | `CaomeiPageHeader`、`CaomeiNavBar`、`CaomeiDrawer`、`CaomeiBreadcrumb`、`CaomeiMenu`/`DropdownMenu`、`CaomeiActionSheet`、`CaomeiTabbar` | 移动端底部导航/抽屉按设计选用；`PageHeader` 1.7.0 新增 |
| 表单/校验 | `CaomeiForm`、`CaomeiFormItem`、`CaomeiInput`、`CaomeiTextarea`、`CaomeiPassword`、`CaomeiSelect`、`CaomeiMultiSelect`、`CaomeiAutoComplete`、`CaomeiSwitch`、`CaomeiCheckbox`、`CaomeiInputNumber`、`CaomeiInputGroup`、`CaomeiMessage`/`Alert` | 校验仍由项目 `useForm`/Zod 承担；1.9.0 `Select`/`AutoComplete` 支持 `required`，可与 FormItem 插槽 `required`/`aria-required` 配合；Select 搜索用 `AutoComplete`（不提供 filter） |
| 数据/列表 | `CaomeiDataTable`、`CaomeiPaginator`、`CaomeiSkeleton`、`CaomeiEmpty`、`CaomeiList`、`CaomeiInfiniteScroll`、`CaomeiVirtualList`、`CaomeiInfiniteScroll` | 文章长列表可选 `VirtualList`/`InfiniteScroll`；`DataTable` 无 `Column`、分页 `lazy` 必填 `rowKey` |
| 浮层/反馈 | `CaomeiDialog`、`CaomeiDrawer`、`CaomeiToast`（Provider）、`CaomeiConfirmDialog`、`CaomeiTooltip`、`CaomeiPopover`、`CaomeiBadge`、`CaomeiTag` | 1.8.0 自动浮层堆栈 + 1.9.0 `--caomei-z-global`；Toast 需根 Provider；1.9.0 Dialog 支持 `maximizable` |
| 内容/阅读 | `CaomeiCard`、`CaomeiImage`、`CaomeiTabs`、`CaomeiDivider`、`CaomeiCollapsible`、`CaomeiSticky`、`CaomeiResult` | 正文 HTML 由服务端 DOMPurify 清洗后渲染；Markdown 渲染如需可在后续评估 `markdown-it` 渲染管线（非组件库职责） |
| 文件/导入 | `CaomeiFileUpload`、`CaomeiButton`、`CaomeiMessage` | OPML 上传前/后校验类型/大小；是否用组件封装可按交互需要决定 |
| 管理端 | `CaomeiDataTable`、`CaomeiDescriptions`、`CaomeiStatistic`、`CaomeiChart`（可选 peer `echarts`/`vue-echarts`）、`CaomeiTabs`、`CaomeiConfirmDialog` | `Chart` 为可选 peer，是否用于日统计图表需先评估包体与依赖；不做图表时可只用表格/统计 |

**暂不需要/不选**：`CaomeiRichTextEditor`（旧版 article 是只读展示，无后台富文本编辑需求；Hook/CustomQuery 用普通文本域/JSON 高级模式即可）、`CaomeiChart` 暂列为可选依赖（如用则需 `echarts` + `vue-echarts` 可选 peer 与按需加载）、不引入 PrimeVue 或 Element Plus/Avue 任何残留。

### 5.5 迁移成本与约束

- 现有 3 个 CRUD 页 + 布局迁移估计 **2–4 人日**（组件/API 改写 + 浏览器验证，来自本仓库静态盘点；1.9.0 支持 `maximizable`/`required` 等减少部分补丁，但新页面设计实现不计入此数）。
- 新 UI 页面（登录/注册/个人/首页/Proxy/OPML/阅读增强等）与体验重做按主草案阶段 1 估算 15–22 人日。
- 迁移前置：确认 Node ≥22 与 CI/Docker 基础镜像；确认 i18n 路由策略；确认管理端权限边界；为 UI 建立 Playwright/视觉/a11y 初始基线（当前仓库无）。
- 主要风险：`caomei-ui@1.9.0` 较新（2026-12-20），上游已知限制（真机 iOS `dvh`/触摸惯性/捏合/拖拽等无设备证据；`Select` 不渲染 `null` 选项；`dialog.maximize` / `dialog.restore` 部分语言文案待母语复核）与未在本仓库验证的 Nuxt 4.3 兼容性需在阶段 1 用浏览器验证并登记；若出现阻塞，按主草案放弃条件处理，不混入第二套 UI 库。

## 6. 移动端体验方案

- **断点与测试视口**：设计以 390px 为移动基线，覆盖 390/768/1440；关键页面纳入移动端视觉/E2E 断言（无横向滚动、主操作可见、表单可用）。
- **导航**：桌面固定/可折叠侧栏；移动端汉堡按钮打开 `CaomeiDrawer` 侧栏或底部导航；当前页高亮有文字/语义 `aria-current`。
- **表格与卡片**：≤768px 将 DataTable 数据页面（feeds/categories/articles/hooks/自定义查询/日志/admin）转为卡片列表，保留字段、状态、主操作与批量操作；列表分页/加载更多；桌面表格不变（参考 caomei-auth 移动会话表与 momei 管理端移动策略）。
- **触控与排版**：主要触控目标 ≥44×44px（caomei-ui 1.8+ 提供 24px 最小命中区，但项目主要按钮/导航应更大）；输入框字号 ≥16px 避免 iOS 自动放大（caomei touch density 可辅助）；正文行高 1.6–1.8、代码块/表格横向滚动容器、图片 `max-width:100%`；长 URL/长标题 `overflow-wrap:anywhere`。
- **交互**：不依赖 hover 显示关键操作（悬停仅辅助）；抽屉/底部操作适配安全区；移动端筛选使用 Drawer/ActionSheet；Toast 位置不遮挡底部操作。
- **验收**：390/768 视口关键流程无横向溢出；移动端 E2E/视觉基线；真实浏览器检查（CSS/计算样式/触控目标尺寸）；记录 caomei-ui 上游未做真机验证的边界。

## 7. 国际化（i18n）方案

- **技术栈（推荐）**：`@nuxtjs/i18n` 10.x + `vue-i18n` 11.x（与 momei/caomei-auth 同代际经验）；`nuxt.config.ts` 配置 `strategy: 'prefix_except_default'`、locale 列表、懒加载模块；`plugins/caomei-locale.ts` 同步 `CaomeiConfigProvider` 语言（`zh-CN`/`en-US` 由 caomei-ui 预注册，其他语言按子路径注册；1.9.0 支持运行期注册响应，仍建议渲染前 `await` 注册）。
- **语言范围（推荐）**：首发 `zh-CN`（默认）+ `en-US`；其余语言（旧版无 i18n，无需兼容 17 语）在词条稳定、有审校资源后按需追加；暂不开启 15+ 语机翻扩散。
- **目录与模块**：`i18n/config/locale-registry.ts`（语言定义、默认语言、回退链、路由前缀、可切换/可索引状态）与 `i18n/locales/{zh-CN,en-US}/{common,app,auth,feeds,articles,hooks,queries,admin,errors}.json`（模块按页面域拆分，按路由懒加载；key 命名稳定、避免复用不同概念的文案）；参考 momei/caomei-auth 的 registry/modules 分层。
- **路由策略（待决策点 3）**：推荐 `prefix_except_default`（`zh-CN` 无前缀、`/en-US/...` 带前缀），保留旧根路径重定向；备选 `no_prefix`（cookie/用户偏好切换，URL 不变，更少 SEO 需求）。切换语言保存 cookie，登录用户可选保存到用户偏好（需扩展 better-auth 用户字段，后续阶段）。
- **组件库文案**：`zh-CN`/`en-US` 已由 caomei-ui 预注册，其他语言用子路径注册；1.9.0 `registerLocale()` 会更新已创建的 provider，但仍建议在根布局首次渲染前 `await` 注册；`useLocale`/`useI18n` 联动日期/数字格式（dayjs locale 同步）。
- **服务端/错误文案**：前端 UI 文案先落地；API 稳定错误码（`code`/`error` 类型）与 `Accept-Language` 本地化在阶段 1/3 逐步补齐；校验消息尽量通过前端 Zod 本地化（服务端仍校验），禁止服务端/前端各自维护两份不一致文案（可共享 key）。
- **门禁**：脚本校验各 locale 文件 key parity、禁止新增硬编码中文/英文界面字符串（白名单例外）；CI 中执行 `i18n` 相关检查；页面视觉测试覆盖中英文长文案不溢出。
- **验收**：界面全部文案（导航、表单、错误、空态、Toast/Confirm、无障碍名）在 zh-CN/en-US 均可切换；切换语言不丢失当前页状态；`<html lang>` 跟随；未出现 raw key；服务器渲染与客户端水合一致（避免 hydration mismatch）。

## 8. 暗色模式方案

- **模式**：`light` / `dark` / `system` 三态；默认跟随系统（首次访问），用户选择持久化（cookie + localStorage 或单 cookie），设置入口在顶栏与个人偏好。
- **实现**：
  - 在服务端渲染前通过 cookie 读取主题，根节点输出 `class="dark"`（或 `data-theme` 与 caomei `darkMode: 'class'` 对齐）；必要时用 `<head>` 内联小脚本在首帧前设置 class，避免 FOUC；
  - 监听 `prefers-color-scheme` 变更（system 模式下实时切换）；修改 `color-scheme` 元信息与浏览器主题色；
  - 统一 token：页面/组件只用 `--caomei-*` 与项目语义变量；浅/深两套对比度按 a11y 要求验证；不在 scoped 样式中硬编码十六进制主色。
- **验证**：关键页面浅/深截图基线、表单聚焦/错误态、表格/卡片/抽屉/Toast/图表（若用）、登录/空态/加载态；切换无闪烁、刷新持久化。
- **风险**：caomei-ui 1.8+ 焦点/表面状态变化、上游默认 dark 预设与项目品牌色映射需按主题文档显式覆盖；第三方内容（用户文章内嵌图片/iframe 不在控制范围，需容器样式约束）。

## 9. 无障碍（a11y）方案

- **基线**：WCAG 2.1 AA（文本对比 ≥4.5:1、大文本 ≥3:1、非文本边界/焦点 ≥3:1；暗色同等验证）；遵循语义化 HTML 优先、ARIA 按需补充。
- **结构**：每页唯一 `<h1>`、标题层级递进；`header/nav/main/aside/footer` 地标；提供“跳到主内容”skip link；页面标题随路由与语言更新；`<html lang>` 随 locale。
- **键盘与焦点**：所有交互可 Tab/Shift+Tab 到达并有可见焦点；Dialog/Drawer 基于 Reka 的焦点圈定/Esc/焦点归还；菜单/Combobox 键盘导航；移动端触控目标；避免键盘陷阱。
- **表单**：每个字段有 `<label>`/可访问名（不只 placeholder）；必填与 `aria-required`；错误用 `aria-invalid` + `aria-describedby` 关联，提交失败聚焦首个错误或提供错误摘要；帮助文本可关联；`CaomeiFormItem` 必填插槽按下游约定绑定。
- **图标/按钮**：纯图标按钮必须有 `label`/`aria-label` 与 tooltip；装饰图标 `aria-hidden`；状态/语义不只用颜色（配文字/图标/模式）。
- **反馈与动态**：Toast/Async 结果用可访问 live region（caomei-ui Toast 自带可访问区域，按组件约定使用）；表单保存 loading 用 `aria-busy`/禁用；避免仅 hover 显示必要信息。
- **测试与证据**：实现阶段加 Playwright + axe 扫描关键页（浅/深/移动），人工检查清单（参考 momei `ui-review-checklist` 的空/加载/错误、文字层级、主操作、分组间距、阅读宽度、对比度 U1–U6）；发现违规需修复或登记例外并说明原因。

## 10. 管理端（admin-only）方案

- **可见性**：`/admin/**` 路由在 `middleware/admin.ts` 校验会话角色；非管理员访问跳转 403/首页；侧栏/菜单/移动导航按 `role === 'admin'` 条件渲染；页面头部可显示管理员标识。
- **服务端保护**：所有管理 API 使用现有 `requireAdmin`；用户/系统/日统计不依赖前端隐藏作为安全边界；普通用户资源 API 继续校验 `userId`（若保留旧版 admin 全量访问则需专门测试与审计，见决策细化文档 §2.3 决策 ③）。
- **功能范围**：用户管理（旧版 CRUD/角色/密码重置/accessToken 策略）、系统信息与危险操作（SQLite vacuum、禁用空订阅、数据库/OS 信息）、日统计（查看/重算/图表可选）；旧版 `/admin/*` 路由跳转新路径。
- **体验**：管理端使用同一套 caomei-ui 表单/表格/三态/移动端卡片策略；危险操作使用 `useConfirm` 明确后果；删除用户等操作需清楚影响范围；不暴露密钥/密码/Token 明文（仅必要掩码/复制一次）。
- **验收**：普通用户导航无管理入口；直接访问 `/admin/*` 与调用管理 API 均被拒绝（测试覆盖）；管理员页面在桌面/移动、浅/深、zh-CN/en-US 下可用且 a11y 检查通过。

## 11. AI 友好功能候选（范围与价值，先评估）

- **边界**：只承接旧版 AI 能力并评估少量“辅助体验”；不做通用 AI 对话产品、工作流编排、自动 Agent 执行或插件市场；所有 AI 生成内容必须可关闭、可编辑、预览确认，不自动执行有副作用操作（保存 Hook、删除、下载等）。
- **功能承接（阶段 2 必做）**：旧版 AI Hook（`aiSummary`：摘要/生成 RSS 分类）、Notification 的 `useAiSummary`/`appendAiSummary`、CustomQuery 的 `useAiSummary`/`appendAiSummary`、OpenAI 兼容 endpoint/model/prompt/超时/上下文参数与错误重试；页面表单需显示密钥脱敏、测试/校验提示与失败降级。
- **可选增强候选（阶段 4）**：

| 候选 | 价值 | 复杂度/风险 | 建议 |
| :--- | :--- | :--- | :--- |
| 阅读页 AI 摘要/翻译快捷入口（复用已配置 AI Hook/模型） | 用户阅读直接受益、可解释 | 低/低（复用配置与 API 封装） | 阶段 4 首选；按文章请求、loading/错误/重试、显示生成标记 |
| Hook/CustomQuery 自然语言→规则草稿 | 降低正则/过滤配置门槛 | 中/中（输出结构校验、正则安全、预览确认） | 阶段 4 备选；只生成可编辑草稿，不自动保存/启用 |
| AI 友好的输出与集成（JSON Feed/稳定错误码/OpenAPI/文档；评估 MCP 只读接口） | 利于自动化与下游消费 | 低–中/低–中 | JSON/错误码/文档随常规工程落地；MCP 仅在明确需求时另立项 |
| 独立 AI 工作流/多 Agent 编排 | 超出承接定位 | 高/高 | 不做 |

- **决策依据**：主草案 §6.2 评分表显示“阅读页摘要/翻译入口”评分最高，“自然语言规则草稿”可作为可编辑辅助；若用户首期只追求承接，可整阶段不启用。

## 12. 验证与质量门（实现阶段要求）

| 层级 | 检查/证据 |
| :--- | :--- |
| 文档 | `lint-md`、`vitepress build`（本草案落档即执行）；实现阶段更新设计/规划文档并保持链接/标题规范 |
| 静态 | `lint`、`typecheck`、`lint:css`（若引入 SCSS 样式文件/规则）、构建 `build` |
| 逻辑/API | Vitest 单元/服务/API 测试；迁移工具 dry-run 与映射测试；鉴权/用户隔离/管理员权限测试 |
| UI/流程 | Playwright（Nuxt 4.3/Nitro）关键流程：登录/注册、OPML、Feed CRUD、阅读、Hook/CustomQuery、管理端；390/768/1440 视口；浅/深；中/英切换；axe 无严重违规或登记例外；视觉基线 |
| 文档/i18n 门禁 | i18n key parity/未翻译/硬编码检查；页面链接/重定向检查；旧 CustomQuery URL 兼容测试 |
| Review Gate | 每个阶段/任务独立 `@code-auditor` / code-quality-auditor 审查 Pass，证据存 `artifacts/review-gate/`（不入库） |

## 13. 未验证假设（UI 专项）

- 本方案中的页面范围基于旧版文档/路由/字段静态分析，未与旧版用户确认其实际高频使用路径；若旧用户主要使用少数 Hook/自定义查询，可裁剪页面深度。
- 当前 next 的 PrimeVue 页面未在本次任务启动运行验证，“组件未注册/图标缺失”为静态检查结论（`plugins/primevue.ts` 与 `.nuxt/components.d.ts`）；实施时需以浏览器实测确认。
- `caomei-ui@1.9.0` 在 Nuxt 4.3 的兼容性、图标/主题/浮层表现、Dialog 最大化与 Node 22+ 构建需在阶段 1 实测；本文引用下游经验来自 momei/dependfix/caomei-auth 本地 1.8.0 记录及 caomei-ui 1.9.0 文档，非本仓库实证。
- 移动端真机（iOS `dvh`/软键盘/触摸惯性/拖拽/捏合）上游无设备证据，本仓库也只能先用浏览器视口模拟；不能以模拟代替真机验收，必要时记录未覆盖边界。
- i18n 首发语言若用户需要更多语种，将影响词条与翻译审校成本；本草案默认仅 zh-CN/en-US。
- 管理端是否保留旧版 admin 跨用户操作语义、demo 账号/角色是否迁移未决（决策细化文档 §2.3 决策 ③）。
