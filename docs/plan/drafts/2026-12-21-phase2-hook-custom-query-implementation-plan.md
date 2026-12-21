# RSS Impact Next 阶段 2 实施规划：Hook 与自定义查询承接（草案，2026-12-21）

> **状态（2026-12-22 更新）：用户已确认本规划及 §8 全部待确认项（按推荐执行），阶段 2 已正式登记到 `docs/plan/todo.md` 并进入实施（2A–2F）。** 本文件保留为规划依据与契约来源；裁定与推送前纪律记录见 `docs/plan/todo.md` 阶段 2 章节，完成状态以 `todo.md`/`roadmap.md` 与验证证据为准。历史说明：本文件最初仅为盘点、拆分与契约设计的草案，不包含实现代码。
>
> **关联文档**：[四阶段实施方案](./2026-12-20-caomei-ui-1.9.0-four-stage-implementation-plan.md)、[决策细化与 S1.0/S1.1 实施就绪计划](./2026-12-21-decision-options-and-s1-implementation-ready-plan.md)、[新定位规划候选](./2026-12-20-repositioning-next-phase-candidates.md)、[UI/UX 与 caomei-ui 迁移方案](../../design/drafts/2026-12-20-ui-experience-redesign.md)、[数据库设计](../../design/database.md)、[迁移方案](../migration.md)、[当前待办](../todo.md)、[积压待办](../backlog.md)。

## 0. 结论摘要

- **阶段 2 目标**：在阶段 1（caomei-ui 1.9.0 + i18n/a11y/E2E 基线，HEAD `d8c64cf`）之上恢复旧版核心自动化能力：6 类 Hook、`filter`/`filterout` 语义、反转触发、Hook/Webhook 日志与保留清理、自定义查询输出（RSS 2.0 / Atom / JSON Feed，兼容 `/api/custom-query/rss/:id?key=`）、资源与日志页面。
- **沿用已采纳决策**：旧库迁移走“离线 CLI + 新库导入 + 旧实例只读回退”（阶段 3 执行）；保留旧数值 ID（new 中为字符串主键）与 `CustomQuery.key`/URL；旧 UI 路由在阶段 3 重定向，旧 REST API 不默认全量兼容；i18n 为 `zh-CN` 默认 + `en-US`，`prefix_except_default`；admin 初期限于 `/admin/*` 管理页，普通业务数据严格按 `userId` 隔离，不新增第三角色；阶段 2 必做旧 AI Hook（`aiSummary`：摘要/生成分类及通知/查询 AI 开关），阶段 4 才可选阅读页摘要/翻译或规则草稿，不做对话/工作流/Agent/MCP 平台。
- **范围边界**：阶段 2 包含 2A 数据模型、2B 出站/队列/日志基础、2C 轻量 Hook 与 AI Hook、2D 下载/BitTorrent Hook 与资源、2E 自定义查询服务与输出/CRUD API、2F 四个业务页面与 E2E/浏览器验证；**不包含** admin 管理页、OIDC/账号补齐、旧库迁移 CLI、Docker 交付、旧 REST 全量兼容、Redis、阶段 4 新 AI 功能。`DailyCount` 仅在 2A 建实体/迁移，统计任务与管理页归阶段 3A（避免 admin 范围提前进入）。
- **Docker 前置结论（推荐）**：**不将修复 Docker `scripts/minify-docker.mjs` 作为阶段 2 前置**。该问题不止缺脚本：当前 `Dockerfile` 的 `CMD ["node", "<%= mainFile %>"]` 仍是模板占位符，旧版 minify 脚本面向 NestJS `dist/index.js`/`dist/main.js` 与 `dist/workers/login-worker.js`，与 Nuxt 自包含 `.output/server/index.mjs` 不兼容，且 `docker.yml` 仅构建不运行冒烟。建议将其列为**阶段 3D（交付）前的独立前置任务**，或与 2A 并行单独立项；修复方案与验收见 §7.2。阶段 2 的本地/CI 构建、单测、API 测试与 Playwright 不依赖 Docker。
- **切片与估算（沿用 20–32 人日区间，细化合计约 23–30 人日）**：2A 数据模型与共享校验（3–4）→ 2B 出站安全/队列/日志/触发（3–4）→ 2C 通知/Webhook/正则/AI + 反转触发（5–6）→ 2D 下载/BitTorrent/资源（4–6）→ 2E 自定义查询服务、输出与 CRUD/公开 RSS 路由（4–5）→ 2F 页面/i18n/E2E/浏览器验证与收口（4–5）。
- **待用户确认点**见 §8：Docker 前置时机、Hook 出站私网策略与 env 口径、新依赖清单（feedsmith/xregexp/qBittorrent 等）、Hook 日志覆盖与脱敏、自定义查询候选集/输出兼容口径、BitTorrent 自动删除边界、AI token 估算方案、是否允许阶段 2 开始实现的时间窗口。

## 1. 基线、约束与范围边界

### 1.1 基线（只读核对）

| 项 | 事实 | 证据 |
| :--- | :--- | :--- |
| 分支 / HEAD | `master` @ `d8c64cf`（阶段 1 收口完成，独立 Review Gate Pass）；工作区干净 | `git status --short`、`git log -3 --oneline` |
| 技术栈 | Nuxt 4.3.1 + Vue 3.5 + TypeScript + TypeORM 1.1 + Nitro tasks；Node `>=22.13`，CI/Docker Node 24 | `package.json`、`nuxt.config.ts` |
| 现有依赖 | 已有 `push-all-in-one@^4.5.1`、`p-queue@^9.1.0`、`fs-extra`、`dayjs`、`zod`、`dompurify`、`jsdom`、`rss-parser`、`bcrypt`；无 `feedsmith`、`xregexp`、`@cao-mei-you-ren/qbittorrent`、`parse-torrent`、`file-type`、`turndown`、`better-bytes`、`openai` | `package.json` |
| 现有实体 | `User/Session/Account/Category/Feed/Article/ProxyConfig`；无 Hook/HookLog/CustomQuery/Resource/DailyCount | `server/entities/` |
| 现有服务 | `FeedFetchService`（抓取→解析→全文→入库）与 `FeedSchedulerService`（每 5 分钟轮询 + p-queue）；无 Hook 触发/执行、无反转触发、无资源目录、无自定义查询输出 | `server/services/feed-fetch.service.ts`、`server/services/feed-scheduler.service.ts`、`server/tasks/rss-fetch.ts` |
| 现有 API | `/api/{feeds,categories,articles,proxy-configs}` 等；无 `/api/hooks`、`/api/hook-logs`、`/api/custom-queries`、`/api/custom-query/rss/:id`、`/api/resources` | `server/api/**` |
| 现有页面 | `pages/{feeds,categories,articles,index,proxy-configs,personal,login,register,about}.vue`；无 hooks/custom-queries/resources/hook-logs 页面；侧栏无对应入口 | `pages/`、`components/layout/app-sidebar.vue` |
| 既有出站安全 | `lib/rss/url-guard.ts` 默认拒绝内网/环回/元数据/IPv4-mapped IPv6，`ALLOW_PRIVATE_FEED_URLS=true` 放行（用于本地 RSS 源/测试）；`lib/rss/fetcher.ts` 支持 http/https 代理与 socks/socks5、超时、maxBytes；当前仅服务 RSS 拉取且未覆盖连接时 DNS 校验 | `lib/rss/url-guard.ts`、`lib/rss/fetcher.ts` |
| 既有 i18n/质量 | `@nuxtjs/i18n@10.7.0`，词条模块 `common/app/nav/auth/errors/feeds/features`；`pnpm run check`（UI 残留 + i18n key parity）；Playwright 3 视口 + axe；`lint-md`/`docs:build` | `i18n/config/locale-registry.ts`、`package.json`、`tests/e2e/` |
| Docker 事实 | `Dockerfile` 引用不存在的 `scripts/minify-docker.mjs`；`CMD ["node", "<%= mainFile %>"]` 为模板占位符；旧版 `rss-impact-server/scripts/minify-docker.js` 面向 NestJS 入口且依赖 `@vercel/nft`/`dist/workers/login-worker.js` | `Dockerfile`、`/root/projects/rss-impact-server/scripts/minify-docker.js` |

### 1.2 已采纳决策约束（阶段 2 必须遵守）

1. **ID 与 URL 兼容**：实体主键统一字符串（`BaseEntity` 已有雪花 ID；迁移时保留旧数值 ID 字符串）；新页面/API 使用稳定新路由，但 `CustomQuery` 公开输出路由必须保持 `/api/custom-query/rss/:id?key=`；`key` 创建时生成（`custom-query-key:<uuid>`），更新不改变，API 返回派生 `url`。
2. **用户隔离**：所有 Hook/HookLog/CustomQuery/Resource API 均要求登录并按 `userId` 过滤；**admin 不默认跨用户读写**；关联的订阅、分类、代理配置必须归属当前用户；公开 RSS 路由仅凭 `key` 访问且只查询该 CustomQuery 所属用户文章。
3. **i18n 与 UI**：新页面全部用 caomei-ui 1.9.0 + `@lucide/vue`，无 PrimeVue/旧主题变量；界面文案全部走 `zh-CN`/`en-US` 词条（新增词条模块并接入 locale registry 与 `check:i18n`）；拒绝硬编码中文。
4. **AI 范围**：`aiSummary` Hook 仅承接旧版 OpenAI 兼容摘要/生成分类与通知/查询的 AI 开关；不做对话式 AI、工作流编排、Agent、MCP 平台；阶段 4 另行确认。

### 1.3 明确不做（阶段 2 非目标）

- 不做旧 REST API 全量兼容层（旧 `/api/hook`、`/api/webhook-log`、`/api/custom-query` 等不保证可用；仅自定义查询 RSS 输出路径兼容）；不做旧库迁移 CLI/旧 UI 路由重定向（阶段 3C）。
- 不做 `/admin/*`（用户/系统/日统计）、OIDC/Auth0、demo 账号策略、Redis 缓存（阶段 3 或更后）。
- 不做阶段 4 的阅读页 AI 摘要/翻译入口、自然语言规则草稿；不做聊天/工作流/Agent/MCP 平台。
- 不在阶段 2 修复 Docker/发布流水线（建议独立前置，见 §7.2）；不推送、不发布。
- 不改变现有 `/feeds`、`/categories`、`/articles`、`/proxy-configs` 的既有契约；仅在 `FeedFetchService` 中增加不影响抓取结果的 Hook 派发挂点。

## 2. 旧版能力与数据结构盘点（只读）

来源：`/root/projects/rss-impact-server`（v1.19.11，NestJS + TypeORM）与 `/root/projects/rss-impact-web`（Element Plus/Avue）。以下为阶段 2 实现与阶段 3 迁移的事实依据。

### 2.1 6 类 Hook 与配置语义

| Hook 类型（`hook.type`） | 旧 `config` 字段与约束 | 旧执行语义（`TasksService`） | 外部依赖/日志 |
| :--- | :--- | :--- | :--- |
| `notification` 推送通知 | `type`（push-all-in-one 渠道 key）、`config` 对象、`option` 对象、`isMergePush`、`isMarkdown`、`isSnippet`、`onlySummary`、`useAiSummary`、`appendAiSummary`、`maxLength`（默认 4096，上限 65535）、`isRemotePush`、`remotePushUrl`（旧版 `ValidateIf+IsOptional` 实际不强制；新 schema 建议 `isRemotePush=true` 时必填并校验安全 URL，作为收紧行为记录）、`remoteForwardKey`（旧版 `@IsOptional`，保持可选以兼容旧配置） | 标题 `检测到【 {feed.title} 】有更新`；可合并（每批最多 5 段）或逐条（每条最多 3 段）按 `maxLength` 分段；`isMarkdown` 走 Markdown/渠道特化；`isSnippet` 纯文本；`onlySummary` 仅摘要；`useAiSummary`/`appendAiSummary` 等待文章 `aiSummary`（重试退避最多 10 次、最长 1h）后替换/前置；本地 `push-all-in-one` 或远程 `push-all-in-cloud /forward`（`AUTH_FORWARD_KEY`） | `push-all-in-one`；生成 `HookLog`（type=`notification`），记录响应/错误摘要 |
| `webhook` | `url`（必填安全 URL，≤1024）、`method`（GET/DELETE/HEAD/OPTIONS/POST/PUT/PATCH/PURGE/LINK/UNLINK，默认 GET）、`query` 对象（≤1024）、`data` 对象/数组（≤2048）、`headers` 对象（≤2048）、`timeout` 秒（默认 60，上限 3600） | 正常触发：发送过滤后的文章数组（实体序列化）；反转触发：发送 `{ feed, message, stack?, cause?, date }`；使用代理配置；响应状态与响应头/体截断入库 | 通用 HTTP；生成 `HookLog`（type=`webhook`） |
| `download` | `suffixes` 正则（必填，≤256）、`skipHashes` 逗号分隔 MD5（≤256）、`timeout` 秒（默认 60，上限 3600） | 从文章 `content` 提取 `src="..."` URL，按 `suffixes` 匹配；每个 URL 计算 `md5(url)+ext` 文件名，流式下载到 `RESOURCE_DOWNLOAD_PATH`（带 Referer/代理/超时）；计算 MD5/体积/MIME；命中 `skipHashes` 标 `skip` 并删文件；同用户同 URL 已存在跳过；其他用户已有 success 同 URL 则复制记录复用文件 | 文件系统 + HTTP；写入 `Resource` |
| `bitTorrent` | `type`（仅 `qBittorrent`）、`baseUrl`（安全 URL）、`username`、`password`、`downloadPath`、`maxSize`/`minDiskSize`（better-bytes 格式如 `1 GiB`）、`autoRemove` | 仅处理 `enclosureType=application/x-bittorrent` 且有 `enclosureUrl` 的文章；`magnet:` 直接解析，http(s) 种子先经代理/SSRF 校验下载；按 infoHash/URL 去重；调 qBittorrent `addMagnet`/`addTorrent`；磁盘空间不足/超 `maxSize` 时标 `skip` 并移除任务；体积未知时轮询 `getTorrent` 最多 10 次（10s→10m）更新资源与文章 `enclosureLength`；状态映射到 `unknown/success/fail/skip` | `@cao-mei-you-ren/qbittorrent`、`parse-torrent`、magnet URI 处理；写入/更新 `Resource` 与 `Article.enclosureLength` |
| `aiSummary` | `type`（仅 `openAI`）、`action`（`summary` / `generateCategory`）、`apiKey`、`model`（默认 `gpt-3.5-turbo`）、`endpoint`（默认 `https://api.openai.com/v1`）、`prompt`、`timeout` 秒（默认 120）、`temperature`（0–1，默认 0）、`maxContextLength`（默认 4096）、`maxTokens`（默认 2048）、`responseFormat`（`text`/`json_object`/`json_schema`）、`minContentLength`（默认 1024，0 不限制）、`isOnlySummaryEmpty`、`isSplit`（默认 true）、`isIncludeTitle`（默认 true）、`contentType`（`text`/`html`，默认 text） | 过滤出满足 `minContentLength` 的文章；`summary` 且 `isOnlySummaryEmpty` 时跳过已有 summary；按 token 切分（`isSplit`）串行请求 OpenAI 兼容 `/chat/completions`；摘要写回 `article.aiSummary`；生成分类解析 `tags` 后合并去重写回 `article.categories` | OpenAI 兼容 HTTP（旧用 `openai` + `gpt-3-encoder`）；不改 `HookLog`（走运行日志） |
| `regular` | `contentRegular`（≤2048）、`contentReplace`（≤2048） | 对过滤后的文章 `content` 与 `contentSnippet` 执行 `XRegExp(contentRegular, 'ig')` 替换；单篇异常仅记录日志并保留原文；批量保存 | 无外部依赖；无 `HookLog` |

补充：`Hook` 另有 `name`（≤256）、`isReversed`（反转模式，默认 false）、`proxyConfigId`（可选，复用 `ProxyConfig`）、`feeds` 多对多关联；`filter`/`filterout` 为 JSON 对象（见 §2.2）。旧版 Hook 有触发优先级：`regular` > `notification` > `webhook` > `aiSummary` > `download` > `bitTorrent`；队列并发由 env 控制（`HOOK_LIMIT_MAX`/`DOWNLOAD_LIMIT_MAX`/`AI_LIMIT_MAX`/`BIT_TORRENT_LIMIT_MAX`/`NOTIFICATION_LIMIT_MAX`，默认 10/5/3/5/5，旧代码 `BIT_TORRENT_LIMIT_MAX` 误读 `AI_LIMIT_MAX` 需修正）。

### 2.2 `filter` / `filterout` 语义（旧 `filterArticles`，Hook 与 CustomQuery 共用）

| 维度 | 规则 |
| :--- | :--- |
| `filter`（保留，全部条件交集） | 字段：`limit`（默认 20，上限 1000）、`time`（秒，0 禁用）、`link`、`title`、`content`、`summary`、`author`、`categories`、`enclosureUrl`、`enclosureType`、`enclosureLength`（可带单位）；缺少字段值的条件跳过；正则使用 `XRegExp(pattern, 'ig').test`；`categories` 任一标签匹配即通过；`enclosureLength` 为解析阈值严格大于文章附件体积才保留（且文章体积为空/0 时跳过）；最后 `slice(0, limit || 20)`。 |
| `filterout`（排除，任一条件匹配即排除） | 字段：`link`、`title`、`content`、`summary`、`author`、`categories`、`enclosureUrl`、`enclosureType`；`categories` 任一标签匹配即排除；缺少字段值跳过。 |
| 时间过滤 | Hook 场景：文章无 `pubDate` 或 `filter.time` 为空/0 时不受限；否则 `now - pubDate <= time` 秒。CustomQuery 场景：旧实现额外在 SQL `where.pubDate >= now - time`（会排除无 `pubDate` 文章）。 |

### 2.3 反转触发（旧 `reverseTriggerHooks`）

- 仅当订阅抓取/解析/保存链路抛错时触发；只触发 `isReversed=true` 且 `type` 为 `notification`/`webhook` 的 Hook（旧实现直接过滤掉其他类型，不进入执行分支；新实现可对误配置的非支持类型记录一次警告，属新行为）。
- 限流：先统计该 `feedId` 最近 1 小时的 Hook 日志数，达到 `REVERSE_TRIGGER_LIMIT`（默认 10）则跳过本轮。
- 通知内容：标题 `检测到【 {feed.title} 】发生错误，请及时检查`；正文包含 feed URL、错误名称/信息、发生时间；堆栈与 cause 仅在开发环境或 admin 用户可见（新方案按安全口径改为仅非生产环境可见，见 §4.11）。
- Webhook 数据：`{ feed, message, stack?, cause?, date }`；同样仅记录 `HookLog`（notification/webhook）。

### 2.4 日志、资源、保留清理与 `DailyCount`

- **`WebhookLog`**：记录 `type`（notification/webhook）、`status`（success/fail/unknown）、`statusCode`、`statusText`、`data`（响应体，截断 8KB）、`headers`（截断 8KB）、`feedId`、`hookId`、`articles` 多对多；错误仅记录 `message/code/statusCode/response`，避免 axios 请求配置中的 Authorization 泄漏。
- **`Resource`**：`url`（http/magnet）、`name`、`path`、`type`（MIME）、`size`、`hash`（必填索引）、`status`（success/fail/skip/unknown）；删除接口按用户权限，先删记录再在无其他成功引用时删除物理文件；保留清理（`RESOURCE_SAVE_DAYS` 默认 30）删除过期记录并清理下载目录中无记录文件（排除 `.sqlite/.db` 防止误删数据库）。
- **日志保留清理**：`LOG_SAVE_DAYS` 默认 30，每日清理过期 `WebhookLog`；旧版另有日志文件清理（新项目沿用 `consola` 输出，不强制实现文件轮转清理）。
- **`DailyCount`**：按日统计 article/resource/webhookLog/feed/category/hook/customQuery/proxyConfig/user 数量，供 `/admin/daily-count` 页面与重算接口使用（阶段 3A）。

### 2.5 自定义查询（`CustomQuery`）与输出契约

- 字段：`name`（≤256）、`scope`（`all`/`category`/`feed`，默认 `all`）、`categories`（M2M）、`feeds`（M2M）、`format`（`rss2.0`/`atom`/`json`，默认 `rss2.0`）、`useAiSummary`、`appendAiSummary`、`key`（创建时生成 `custom-query-key:<uuid>`，≤256，更新不可改）、`filter`、`filterout`；`url` 为派生字段，格式 `${BASE_URL}/api/custom-query/rss/${id}?key=${key}`。
- 公开访问：`GET /api/custom-query/rss/:id?key=...`，无需登录；校验顺序为 id 合法（400）→ key 存在（403）→ 查询存在（404）→ key 相等（403）→ 查询必须有 `userId`（403）；查询结果按 `customQuery.userId` 限定，不能泄露其他用户文章；旧实现按 `scope=all/category/feed` 组合 `where`，`scope=category` 取所选分类的 feeds，`scope=feed` 取所选订阅；`filter.time` 走 SQL 预过滤；`filter/filterout` 复用 `filterArticles`。
- 输出内容：`title=name`、`link/feedLink=url`、`description/subtitle=自定义查询：{name}`、`author=CaoMeiYouRen`、`ttl=300`、`lastBuildDate=now UTC`；条目经 `articleToDataItem`：正文换行转 `<br>`，`appendAiSummary` 在正文/摘要前加 AI 输出，`useAiSummary` 用 `aiSummary` 替换 summary（否则 `summary || contentSnippet.slice(0,256)`），`pubDate/updated` 为 UTC 字符串，带 enclosure 与 categories。
- 格式与响应头（旧版精确契约）：`json` → JSON Feed，`Content-Type: application/feed+json; charset=UTF-8`；`rss2.0` → RSS 2.0，`Content-Type: application/xml; charset=UTF-8`；`atom` → Atom，`Content-Type: application/xml; charset=UTF-8`；使用 `feedsmith` 生成，输出做空行压缩；缓存 TTL 300 秒，键 `custom-query-rss:${id}:${key}`，更新/删除查询时清除缓存（旧实现只在更新时清缓存）。
- 旧版已知缺陷（阶段 2 建议修正并在 §4.11 说明）：`article.pubDate.toUTCString()` 对空 `pubDate` 会抛错；`take: limit||20` 先于 `filterArticles` 导致匹配不足；`responseFormat` 默认生成分类时传 `json` 而非 OpenAI 的 `json_object`；`regular` 空正则会破坏正文。

### 2.6 旧数据结构与连接表（阶段 3 迁移依据）

| 旧表/实体 | 新实体/表（阶段 2 设计） | 字段/关系映射与说明 |
| :--- | :--- | :--- |
| `hook` | `Hook` / `hook` | 保留 `name/type/config/filter/filterout/isReversed/proxyConfigId`；旧 `id` 数值迁移时转字符串；`createdAt/updatedAt` → `created_at/updated_at`；`config/filter/filterout` 继续 JSON 存储。 |
| `webhook_log` | `HookLog` / `hook_log` | 保留 `type/status/statusCode/statusText/data/headers/feedId/hookId`；新增 `retryCount`（默认 0）；`data/headers` 存储前脱敏截断；关联文章改 `hook_log_articles`。 |
| `custom_query` | `CustomQuery` / `custom_query` | 保留 `name/scope/format/useAiSummary/appendAiSummary/key/filter/filterout`；`key` 唯一索引；`userId` 必填；`url` 不落库（响应派生）。 |
| `resource` | `Resource` / `resource` | 保留 `url/name/path/type/size/hash/status`；`hash` 索引；`sizeFormat` 派生不落库。 |
| `daily_count` | `DailyCount` / `daily_count` | 保留 `date/rawDate/articleCount/resourceCount/webhookLogCount/feedCount/categoryCount/hookCount/customQueryCount/proxyConfigCount/userCount`。 |
| `feed_hooks_hook` | `feed_hooks` | 显式 `@JoinTable({ name: 'feed_hooks' })`，列 `feed_id`/`hook_id`，双方删除级联清理（旧表名/列名在阶段 3 迁移脚本中映射）。 |
| `custom_query_categories_category` | `category_custom_queries` | 显式连接表，列 `category_id`/`custom_query_id`（迁移脚本映射旧表/列）。 |
| `custom_query_feeds_feed` | `feed_custom_queries` | 显式连接表，列 `feed_id`/`custom_query_id`（迁移脚本映射旧表/列）。 |
| `webhook_log_articles_article` | `hook_log_articles` | 显式连接表，列 `hook_log_id`/`article_id`。 |

> 迁移说明：旧 `user` 表使用自增整数与多角色字段，新旧 ID 映射由阶段 3C 迁移 CLI 负责；阶段 2 仅需保证新实体主键为字符串、外键字段为字符串、关系表名显式声明，便于保留旧 ID/外键（与四阶段方案决策 ① 一致）。

### 2.7 旧路由/API 与新路由映射

| 能力 | 旧路径（NestJS，`/api` 前缀） | 新路径（阶段 2 设计） |
| :--- | :--- | :--- |
| Hook CRUD | `GET/POST/PUT/DELETE /api/hook`（ACL-CRUD，含批量/表单配置） | `GET/POST /api/hooks`、`GET/PUT/DELETE /api/hooks/:id`、`GET /api/hooks/options` |
| Hook/通知日志 | `GET /api/webhook-log` | `GET /api/hook-logs`、`GET /api/hook-logs/:id`（只读） |
| 自定义查询 CRUD | `GET/POST/PUT/DELETE /api/custom-query` | `GET/POST /api/custom-queries`、`GET/PUT/DELETE /api/custom-queries/:id` |
| 自定义查询输出 | `GET /api/custom-query/rss/:id?key=` | **保持完全相同**：`GET /api/custom-query/rss/:id?key=`（Nitro 路由 `server/api/custom-query/rss/[id].get.ts`） |
| 资源 | `GET/DELETE /api/resource`（列表/详情/删除，另 `GET /api/resource/typeDicData` 类型字典；旧控制器 `create:false`/`update:false`） | `GET /api/resources`、`GET/DELETE /api/resources/:id` |
| 日统计 | `GET /api/daily-count`、`POST /api/daily-count/reCount` | 阶段 3A（admin）；阶段 2 仅建实体 |
| 旧页面 | `/hook`、`/custom-query`、`/webhook-log`、`/resource` | `/hooks`、`/custom-queries`、`/hook-logs`、`/resources`；旧路由 301/302 重定向在阶段 3C |

## 3. 当前项目缺口（按阶段 2 范围）

| 缺口 | 现状 | 阶段 2 需补齐 | 归属切片 |
| :--- | :--- | :--- | :--- |
| 实体/迁移 | 无 Hook/HookLog/CustomQuery/Resource/DailyCount；Feed 无 hooks/customQueries 反向关系；`server/database/index.ts` 只注册 7 个实体 | 新增 5 实体 + Feed/Category 反向关系 + 注册 + 增量迁移（双引擎分支） | 2A |
| 共享校验/纯逻辑 | 无 Hook 配置/过滤/输出转换/字节解析/log sanitize | Zod discrimin union 配置校验、`filterArticles` 语义移植、`articleItemFormat`/`articleToDataItem`、XRegExp 安全封装、密钥掩码/日志脱敏 | 2A/2C |
| 出站调用 | `fetchUrl` 仅 GET、仅 RSS 场景；SSRF 只有预解析、不覆盖连接时与 Hook 场景；无任意方法/请求体/流式下载 | 共享出站 HTTP（方法/头/查询/体/超时/代理/重定向/流与大小上限）；连接时 DNS 校验与私网白名单策略；复用现有代理 socket 实现 | 2B |
| 触发与执行 | `FeedFetchService` 只入库，不派发 Hook；失败只写错误字段 | 入库后派发正常 Hook；抓取异常派发反转 Hook；p-queue 并发/优先级/超时/日志/限流；Nitro 保留清理任务 | 2B/2C |
| 6 类执行器 | 无 | notification（push-all-in-one/远程）、webhook、regular、aiSummary（OpenAI 兼容）、download、bitTorrent（qBittorrent） | 2C/2D |
| 自定义查询 | 无服务/API/页面/缓存 | 查询解析、scope 过滤、AI 开关、feedsmith 三格式输出、key 授权、缓存与失效、旧路径兼容路由 | 2E |
| 资源管理 | 无 Resource 模型/目录/服务/页面 | 下载落盘、MD5/MIME/跳过、保留清理、按用户列表/删除（物理文件引用保护） | 2D/2F |
| API | 无可直接复用的 Hook/查询/日志/资源 API | CRUD/列表/详情/删除、归属校验、配置脱敏、公开 RSS 路由 | 2C/2D/2E |
| 页面/导航/i18n | 无 4 个业务页面与导航项；无词条模块 | `/hooks`、`/custom-queries`、`/resources`、`/hook-logs` + 组件/表单/移动端/暗色/a11y/词条 | 2F |
| 测试 | 无 Hook/CustomQuery 相关单测/API/E2E | 纯函数、服务、API 集成（外部服务 mock）、Playwright/axe/截图 | 各切片 + 2F |
| 依赖 | 缺 `feedsmith`/`xregexp`/qBittorrent 等 | 2B/2C/2D/2E 前完成供应链评估、锁版本与是否升级 `push-all-in-one` 的确认（本轮不安装） | 2B+ |

## 4. 阶段 2 目标架构与关键设计

### 4.1 模块分层（建议文件结构）

```text
lib/
  hooks/
    types.ts               # HookType、6 类配置类型、Filter/FilterOut、Log 类型
    constants.ts           # 选项常量（hook 类型、AI action/contentType、格式、方法；push 类型走 API options）
    filter.ts              # filterArticles / 匹配语义 / 字节解析（XRegExp 统一封装）
    article-format.ts      # getArticleContent / articleItemFormat / articlesFormat / markdown / split
    token.ts               # token 估算/切分（方案见 §4.5）
  custom-query/
    data-item.ts           # articleToDataItem（空 pubDate 安全处理）
    serializers.ts         # RSS 2.0 / Atom / JSON Feed（feedsmith）
  outbound/
    url-guard.ts           # 共享 SSRF 守卫（连接时 lookup + 重定向逐跳校验 + 允许私网/白名单）
    request.ts             # 通用 HTTP 请求（方法/头/查询/体/超时/代理/流/大小上限）
  utils/
    bytes.ts               # parseDataSize/formatDataSize（或 better-bytes 适配）
server/
  entities/{hook,hook-log,custom-query,resource,daily-count}.entity.ts
  schemas/{hooks,custom-queries,resources}.ts
  services/
    hook-engine.service.ts / hook-dispatcher.ts
    executors/{notification,webhook,download,bit-torrent,ai-summary,regular}.executor.ts
    hook-log.service.ts / hook-secret.ts / hook-cleanup.service.ts
    resource.service.ts
    custom-query.service.ts / custom-query-cache.ts
  api/
    hooks/{index.get.ts,index.post.ts,options.get.ts,[id].get.ts,[id].put.ts,[id].delete.ts}
    hook-logs/{index.get.ts,[id].get.ts}
    custom-queries/{index.get.ts,index.post.ts,[id].get.ts,[id].put.ts,[id].delete.ts}
    custom-query/rss/[id].get.ts
    resources/{index.get.ts,[id].get.ts,[id].delete.ts}
  tasks/hook-retention.ts
pages/{hooks,custom-queries,resources,hook-logs}.vue
components/{hooks,custom-queries,resources,hook-logs}/*.vue
i18n/locales/{zh-CN,en-US}/{hooks,customQueries,resources,hookLogs}.json  # 或按最终模块登记
```

> 文件位置最终以项目现有 alias/自动导入为准；`lib/**` 保持纯逻辑可 Vitest；`server/**` 负责数据库/API/运行时。

### 4.2 数据模型、索引与迁移（2A）

- **实体**：
  - `Hook`：`id`（字符串雪花，保留旧 ID 由迁移写入）、`userId`（索引）、`name`（索引，≤256）、`type`（varchar 128）、`config`（json）、`filter`（json）、`filterout`（json）、`isReversed`（boolean 默认 false）、`proxyConfigId`（可空，`ManyToOne ProxyConfig` onDelete SET NULL）、`feeds`（`ManyToMany Feed`，显式连接表 `feed_hooks`，删除 Hook 时清理连接）。
  - `HookLog`：`userId`（索引）、`hookId`/`feedId`（可空，`ManyToOne` onDelete SET NULL）、`type`（notification/webhook）、`status`（success/fail/unknown）、`statusCode`（integer 可空）、`statusText`（≤128 可空）、`data`（json 可空）、`headers`（json 可空）、`retryCount`（int 默认 0）、`articles`（`ManyToMany Article`，连接表 `hook_log_articles`）；索引 `idx_hook_log_user_id`、`idx_hook_log_feed_created`（for 反转限流按 feed+时间计数）、可选 `(hook_id)`。
  - `CustomQuery`：`userId`（索引）、`name`、`scope`（默认 all）、`format`（默认 rss2.0）、`useAiSummary`/`appendAiSummary`（默认 false）、`key`（唯一索引，≤256）、`filter`/`filterout`（json）；`categories`（连接表 `category_custom_queries`）、`feeds`（连接表 `feed_custom_queries`）。
  - `Resource`：`userId`（索引）、`url`（text）、`name`（≤1024 可空）、`path`（≤2048 可空）、`type`（≤128 可空）、`size`（integer/bigint 可空）、`hash`（索引，≤128）、`status`（success/fail/skip/unknown）；`sizeFormat` 派生不落库。
  - `DailyCount`：无 `userId`（全局统计，供 admin 页面）；`date`（索引，YYYY-MM-DD）、`rawDate`（可空索引）、9 个计数列（integer 默认 0）。阶段 2 不实现统计任务（阶段 3A）。
- **关系补充**：`Feed` 增加 `hooks`/`customQueries` 反向关系（不新增列）；`Category` 增加 `customQueries` 反向关系；`ProxyConfig` 可加 `hooks` 反向关系（可选）。
- **迁移**：生成 `server/migrations/<timestamp>-AddHookCustomQuerySchema.ts`，按 `scripts/fix-migrations.mjs` 惯例生成 SQLite `better-sqlite3` 与 PostgreSQL/MySQL 可执行的双分支（当前数据库配置支持 `sqlite`/`postgres`/`mysql`），包含所有表、索引、连接表、外键与 `down()`；迁移需幂等/可回滚；测试至少覆盖 SQLite 新建库全迁移 + 重复 `migration:run` 幂等；PostgreSQL/MySQL 分支静态比对与可行容器实测，并在结果中记录未实测边界。
- **旧配置兼容**：Zod schema 对历史配置允许缺省字段并填默认值（`.default(...)`），对未知字段保留策略见 §4.11；准备 `tests/fixtures/legacy/hook-configs.json`（6 类含旧样例）与 `custom-query` 样例，验证旧 JSON 可解析且重新保存不丢关键字段。

### 4.3 共享出站 HTTP / SSRF / 密钥与日志脱敏（2B）

- **共享出站模块**：扩展 `url-guard` 为共享守卫，在 `http.request`/TLS/socks 连接建立阶段用自定义 `lookup` 校验真实解析地址（防 DNS rebinding 与 TOCTOU），每一跳重定向重新校验协议/地址；默认拒绝私网/环回/链路本地/云元数据/IPv4-mapped IPv6/保留段；支持显式 `allowPrivate`/`allowedCidrs`/`blockedCidrs`；元数据地址始终拒绝（除非显式 allowlist）。
- **环境变量口径**：保留现有 `ALLOW_PRIVATE_FEED_URLS=true` 只用于 RSS 源（本地 RSSHub/测试，避免破坏既有行为）；Hook 出站（webhook/notification/download/BitTorrent/AI endpoint/远程推送）新增/对齐旧版语义：`SSRF_GUARD_ENABLED`（默认 true）、`SSRF_ALLOW_PRIVATE_NETWORK`（默认 false）、`SSRF_ALLOWED_CIDRS`、`SSRF_BLOCKED_CIDRS`；拒绝时抛 `SsrfBlockedError` 并只写脱敏日志。qBittorrent/自建本地 OpenAI 端点等本地服务需用户显式开启或加入允许 CIDR，文档写入 `usage.md`；测试环境通过注入选项或专用测试 env 开启（新测试不依赖真实公网）。
- **请求能力**：支持任意旧版方法（含 `PATCH`/`PURGE` 等作为**出站 webhook 方法**，不违反本项目 API 仅用 GET/POST/PUT/DELETE 的入站规则）、query 序列化、JSON 请求体、自定义 header、超时、代理（复用现有 HTTP CONNECT/SOCKS5 实现）、重定向上限、响应状态/头/体大小上限、流式下载（写文件 + 进度/字节上限）与响应文本解析；禁止自动携带用户配置之外的凭据。
- **通知包装**：移植旧 `runPushAllInOne` 关键行为（Markdown/OneBot/钉钉/企业微信/PushDeer/PushPlus 等渠道处理、Telegram/Discord 代理、远程 `/forward` + `AUTH_FORWARD_KEY`、发送前对 config/option URL 与 `CustomEmail` SMTP host 做 SSRF 扫描、日志只记录 type/configKeys 不打印密钥）；`push-all-in-one` 当前 4.5.1 与旧 4.7.2 的渠道类型集合需在实现前核对（§8）。
- **密钥与日志脱敏**：
  - `hook-secret`：GET 返回 Hook 配置时对敏感字段（notification 的 `config` 值/`remoteForwardKey`、webhook 敏感 header、qBittorrent `password`、AI `apiKey`）替换为固定掩码（如 `••••••••`）；PUT 更新时，值为掩码/缺省则保留已存密钥，仅当用户输入新值才替换（嵌套对象/数组路径同样适配）；日志与错误响应绝不打印配置对象。
  - `HookLog` 写入前：header/body 递归按敏感 key 正则（`authorization|cookie|token|secret|password|api[-_]?key|proxy-authorization` 等）替换为 `[REDACTED]`；值超 8KB 截断并标记；只保留响应侧数据，绝不保存请求配置中的 Authorization/密钥。
  - 错误响应统一脱敏，不向客户端返回内部 URL/堆栈/上游敏感体（仅保留可操作摘要），完整错误仅进服务端日志（日志也不含密钥）。

### 4.4 Hook 执行引擎、队列、触发、反转与日志（2B/2C）

- **触发挂点**：`FeedFetchService` 在文章保存后调用 Hook 引擎正常派发（不阻塞抓取结果；内部捕获异常只记日志，不影响 `FeedFetchResult`/采集状态）；抓取/解析/入库抛错时派发反转触发（同样不覆盖原错误处理/错误计数字段）。调度器与手动刷新、刷新 API、定时任务共用该挂点（对齐旧 `getRssContent` 行为）。
- **加载与归属**：按 `feed.id` 加载关联 hooks 与 hook.proxyConfig，强制 `hook.userId === feed.userId`（过滤跨用户脏关联，复用现有归属校验思路）；正常触发排除 `isReversed=true`；反转触发仅保留 `isReversed=true` 且类型为 notification/webhook。
- **过滤与优先级**：调用共享 `filterArticles`；过滤后无文章则跳过；p-queue 并发使用 env（默认值对齐旧版并修正 BitTorrent 读取错误）；优先级顺序保持 `regular → notification → webhook → aiSummary → download → bitTorrent`；单任务超时 10 分钟（通知/下载/AI/媒体子任务可分别配置上界）；执行器吞掉单次错误并记日志/日志表，不能拖垮队列；模块级队列在单实例进程内运行（重启丢失未完成任务——记录为已知限制，见风险）。
- **反转**：记录错误信息（URL/名称/消息/时间；stack/cause 仅非生产环境），检查最近 1 小时该 feed 的 `HookLog` 数量 < `REVERSE_TRIGGER_LIMIT`（default 10）；通知格式与 webhook payload 按 §2.3 输出；反转执行也写入 `HookLog`，不触发二次反转造成环。
- **HookLog 生命周期**：notification/webhook 执行前先落库 `status=unknown`（避免进程崩溃无线索），完成后更新 `success/fail`、`statusCode/statusText/data/headers/retryCount`；关联文章集合写入 `hook_log_articles`；提供按用户分页查询（过滤 type/status/hookId/feedId）；保留清理任务删除超过 `LOG_SAVE_DAYS`（默认 30）的日志；通知日志记录每次实际推送（含分段）对应的文章集合；不记录其他 hook 类型到 `HookLog`（保持旧语义；其运行错误走 `consola` 日志，是否扩展全类型日志见 §8 待确认）。
- **保留清理任务**：Nitro 定时任务 `hook-retention`（建议每日 04:00，时区随服务；注册到 `nuxt.config.ts` scheduledTasks），执行：过期 `HookLog` 删除；过期 `Resource` 记录删除 + 下载目录孤儿文件清理（仅限 `RESOURCE_DOWNLOAD_PATH` 内、排除 `.db/.sqlite`、校验路径不越界、仅当无剩余资源引用同一路径/URL 时删除）；多实例并发下清理操作需幂等（唯一实例假设，文档注明）。下载/BitTorrent 资源相关清理与 2D 共用 `ResourceService`。

### 4.5 6 类 Hook 执行器要点（2C/2D）

| 执行器 | 核心行为与验收要点 | 依赖/测试 |
| :--- | :--- | :--- |
| `notification` | 按 §2.1 格式化与分段（合并最多 5 段/逐条最多 3 段，title≤256，desp≤maxLength，空分段跳过），`useAiSummary/appendAiSummary` 的等待策略（重试退避最多 10 次/1h；超时记录错误后继续）；本地/远程推送；`HookLog` 记录每次推送；渠道配置校验与 SSRF 扫描；Mock `push-all-in-one` 与本地远程服务；对无 AI summary 的文章不崩溃 | 复用 `push-all-in-one`（核对版本渠道列表）、`lib/hooks/article-format.ts`、`lib/outbound/request.ts`、测试旧 `notification.test.ts` 的 SSRF 用例 |
| `webhook` | 正常 payload 为过滤后文章数组（显式字段映射、UTC 时间、id 字符串、排除 userId/关联等内部字段）；反转 payload 为 `{ feed: 安全 feed 摘要, message, stack?, cause?, date }`；支持 query/headers/body/method/timeout/代理/SSRF；响应截断+脱敏写入 `HookLog`；失败状态码/错误摘要落库；不自动重试（避免重复副作用；重试策略见风险/待确认） | 本地 mock HTTP 服务器（不同方法/状态码/超时/重定向/SSRF 拒绝）、API/服务集成测试 |
| `regular` | 校验 `contentRegular` 非空且能编译（XRegExp `ig`）；替换 `content` 与 `contentSnippet`；单篇异常不拖垮其他文章；批量保存；空正则/非法正则创建时 400，历史配置运行时跳过并记录警告 | XRegExp、纯函数单测 + 服务测试（含替换内容含 `$1`/后向引用等旧行为） |
| `aiSummary` | 仅 `openAI` 类型；按旧行为和默认值（§2.1）筛选文章；`summary`/`generateCategory` 提示语与自定义 `prompt`；`/v1/chat/completions` 兼容请求（自定义 HTTP 客户端 + 代理/SSRF/超时，不引入整套 SDK 或按确认引入）；token 估算/切分策略见 §8；响应 `content` 解析；摘要写 `aiSummary`、标签并入 `categories` 去重；错误不写坏数据、记录运行日志；mock OpenAI 服务器覆盖分段/空响应/错误/JSON 解析/tags 异常 | 本地 mock OpenAI HTTP；`lib/hooks/token.ts` 单测；敏感 apiKey 脱敏测试 |
| `download` | 提取正文 `src` URL（兼容旧双引号并扩展单引号/HTML 属性解析需测试）；`suffixes` 正则大小写不敏感；按 URL MD5+扩展名落盘 `RESOURCE_DOWNLOAD_PATH`；流式下载 + 代理/SSRF/超时/大小上限（策略见 §8）；计算 MD5/MIME/大小；`skipHashes` 标 skip 并删文件；同用户同 URL 跳过；跨用户同 URL 复用资源记录（共享文件路径按 §4.11 保护）；失败标 `fail` 保留记录；写入/更新 `Resource` | `lib/outbound/request.ts`、`file-type`、`crypto`、`fs-extra`、`ResourceService`；mock 文件服务器/超限/跳过哈希/并发 |
| `bitTorrent` | 仅处理 `enclosureType=application/x-bittorrent` 且有 `enclosureUrl`；`magnet:` 解析或 http(s) 种子下载（代理/SSRF/超时/大小上限）；按 hash/url 去重；qBittorrent 客户端完成 `addMagnet`/`addTorrent`/`getMainData`/`listTorrents`/`getTorrent`/`removeTorrent`；磁盘空间不足/超 `maxSize` 标 skip 并移除；体积未知轮询（退避）更新 `Resource` 与文章 `enclosureLength`；`autoRemove` 仅对受管资源（推荐，§8）；状态映射与错误日志 | `@cao-mei-you-ren/qbittorrent`（mock）、`parse-torrent`、magnet URI 生成；测试去重/上限/磁盘/轮询/自动删除边界/SSRF |

**共同要求**：所有外部服务在测试中本地 mock 或注入客户端，禁止访问真实生产服务；每个执行器有独立错误隔离与超时；运行日志不输出密钥/完整配置；执行器可注入 dataSource/依赖便于 Vitest 集成测试。

### 4.6 CustomQuery 服务、输出与缓存（2E）

- **服务流程**：校验 id/key → 读取查询 + 关系 → 校验 userId/scope 关系（`scope=category` 必须有分类，`scope=feed` 必须有订阅；查询/关系均属于查询所属用户）→ 构造候选文章（按 `userId`、scope、`filter.time` 过滤，候选窗口策略见 §4.11）→ `filterArticles` 过滤/排除 → `articleToDataItem` + `useAiSummary/appendAiSummary` → feedsmith 生成格式 → 返回 `{ headers, body }`。
- **缓存**：`custom-query-cache.ts` 内存有界 TTL 缓存（默认 300s，可用 env `CACHE_EXPIRE` 秒调整；按 `id:key` 键；缓存成功响应；错误不缓存）；更新/删除 CustomQuery 后立即失效（创建无需清）；不缓存 `key` 到日志；重启失效可接受（旧版默认内存缓存同语义；不引入 Redis）。若未来多实例部署再评估外置缓存。
- **公开路由契约**：`GET /api/custom-query/rss/:id?key=`：`key` 缺失/错误 403；id 非法 400；查询不存在 404；查询未绑定用户 403；响应不使用统一 JSON envelope，直接返回 XML/JSON 字符串与旧版精确 `Content-Type`；key 比较使用恒定时间比较（长度不同直接拒绝，避免时序侧信道）；错误响应不得回显 key；不记录 key 到访问日志/应用日志；`Cache-Control` 可加但不得破坏兼容（默认不加或按旧无该头，测试不强制）。
- **CRUD API**：见 §4.7；创建生成 `key` 与派生 `url`；更新不改 key；分类/订阅关联使用 `categoryIds`/`feedIds`（新 API 契约，非旧 REST 兼容）；响应仅当前用户可见。
- **输出测试**：三种格式快照/结构断言（XML 解析/JSON 字段）、空 pubDate、无内容、AI 开关、过滤/排除、时间窗口、scope all/category/feed、key 正确/错误/缺失、未认证不可访问 CRUD、跨用户隔离、缓存命中/更新失效、URL 派生格式、旧 fixture 输出契约。

### 4.7 API 契约（阶段 2 新增，均按项目 `docs/standards/api.md`）

| 方法与路径 | 鉴权 | 请求/查询契约 | 成功响应（统一 envelope，除公开 RSS） | 主要错误 |
| :--- | :--- | :--- | :--- | :--- |
| `GET /api/hooks` | 登录 | `page/limit`（默认 20/上限 100）、`type?`、`keyword?`、`isReversed?` | 分页 `Hook` 列表：id/name/type/isReversed/proxyConfigId/feeds 摘要/updatedAt；config 敏感字段掩码（或列表不回传 config，详情回传掩码；实现前定稿，建议列表不回传 config 减少暴露） | 401 |
| `GET /api/hooks/options` | 登录 | 无 | hook 类型、push-all-in-one 渠道选项（value/label）、AI action/contentType、BitTorrent 类型、webhook method 选项 | 401 |
| `GET /api/hooks/:id` | 登录 | 路径 id | 详情：完整字段 + 关联 feeds 摘要 + proxyConfigId；config 按 §4.3 掩码 | 401/404 |
| `POST /api/hooks` | 登录 | `name`、`type`、`config`（按 type 校验）、`filter`、`filterout`、`isReversed?`、`proxyConfigId?`、`feedIds?` | 创建结果（掩码 config） | 400 校验/归属、401、404 |
| `PUT /api/hooks/:id` | 登录 | 任一部分字段；必须归属本人；掩码配置值视为保留原密钥；至少一个字段；关系归属校验；允许改 type 时要求提供新 type 对应 config | 更新结果（掩码） | 400/401/404 |
| `DELETE /api/hooks/:id` | 登录 | 路径 id | 删除结果（连接表清理，日志 hookId 置空） | 401/404 |
| `GET /api/hook-logs` | 登录 | `page/limit`、`type?`、`status?`、`hookId?`、`feedId?`、时间范围可选 | 分页日志摘要（不含完整 data/headers，含关联 hook/feed 摘要与 articles 摘要） | 401 |
| `GET /api/hook-logs/:id` | 登录 | 路径 id | 日志详情（data/headers 为已脱敏截断值） | 401/404 |
| `GET /api/custom-queries` | 登录 | `page/limit`、`keyword?`、`format?` | 分页查询摘要（含 categories/feeds 摘要、`url`、`key` 仅本人可见） | 401 |
| `GET /api/custom-queries/:id` | 登录 | 路径 id | 查询详情（含 `url`） | 401/404 |
| `POST /api/custom-queries` | 登录 | `name`、`scope?`、`format?`、`useAiSummary?`、`appendAiSummary?`、`filter?`、`filterout?`、`categoryIds?`、`feedIds?` | 创建结果（含生成 `key`/`url`） | 400 校验/scope 关系/归属、401 |
| `PUT /api/custom-queries/:id` | 登录 | 任一部分字段（不含 key）；scope/关系校验；更新后缓存失效 | 更新结果 | 400/401/404 |
| `DELETE /api/custom-queries/:id` | 登录 | 路径 id | 删除结果（关系清理、缓存失效） | 401/404 |
| `GET /api/custom-query/rss/:id?key=` | 无需登录（key 授权） | 路径 id，query `key` | 原始 RSS/Atom/JSON，无 envelope，旧版 Content-Type 精确对齐 | 400/403/404 |
| `GET /api/resources` | 登录 | `page/limit`、`status?`、`type?`、`hash?`、`keyword?` | 分页资源列表（`sizeFormat` 派生） | 401 |
| `GET /api/resources/:id` | 登录 | 路径 id | 资源详情 | 401/404 |
| `DELETE /api/resources/:id` | 登录 | 路径 id | 删除记录与安全清理物理文件（仍有引用时不删文件） | 401/404 |

通用约定：列表遵循现有 `paginationSchema`（上限 100）；更新使用 `PUT`（不用 `PATCH`）；错误使用现有 `Errors`/统一 envelope；所有 id 为字符串；关联资源归属校验失败返回 400/403 并明确字段但不泄露其他用户数据（建议统一 404/400，与现有 feeds/categories API 一致）；所有写操作输入 Zod 校验（含长度/枚举/正则/JSON 大小）；`HookLog` 与 `Resource` 无创建/更新 HTTP 写入接口（由引擎/服务内部写入）；`GET /api/resources` 不返回磁盘绝对路径（`path` 仅内部/或详情按需脱敏，建议 API 不回传本地绝对路径，页面展示 name/url/type/size/hash/status）。

### 4.8 权限与用户隔离清单（验收必测）

1. 未登录访问所有 `/api/{hooks,hook-logs,custom-queries,resources}` 与页面 → 401/跳转登录；公开 RSS 路由不受 session 影响。
2. 用户 A 不能通过 id 读取/更新/删除用户 B 的 Hook/HookLog/CustomQuery/Resource；列表只返回本人；HookLog 只返回本人日志（即使 hook/feed 关联被污染也过滤）。
3. 创建/更新 Hook 时 `feedIds`/`proxyConfigId` 必须属于本人；创建/更新 CustomQuery 时 `categoryIds`/`feedIds` 必须属于本人；跨用户关联全部拒绝（含旧数据脏关联读取过滤）。
4. 公开 RSS 只查询 CustomQuery 所有者文章，`scope=category/feed` 额外限制 feeds 属于所有者；错误 key/缺失 key 不泄露查询内容与文章。
5. admin 不绕过上述隔离（仅 `/admin/*` 后续阶段可管理全局数据；阶段 2 所有业务 API 不引入 admin 旁路）。
6. Hook 执行时再次校验 hook.userId 与 feed.userId 一致（防止入队后/脏数据跨用户触发）。
7. 所有测试覆盖两种用户（含跨用户 ID 猜测）与错误响应不泄露内部细节。

### 4.9 页面、组件、导航与 i18n（2F）

- **导航**：`components/layout/app-sidebar.vue` 新增 `hooks`、`custom-queries`、`resources`、`hook-logs` 入口（`@lucide/vue` 图标 + `nav.*` 词条）；保持响应式抽屉/折叠/当前页高亮；更新 `nav` 词条中英文。
- **`/hooks`**：桌面 `CaomeiDataTable` + 移动卡片；列表显示名称/类型/关联订阅数/反转/更新时间/操作；筛选类型/关键词/反转；`CaomeiDrawer`/`Dialog` 表单：名称、类型、反转开关、关联订阅多选、代理配置（`''` 哨兵 + `allowEmptyValue` 映射 null）、按类型分支配置字段、共享 `filter/filterout` 条件编辑（可读字段而非仅原始 JSON：limit/time/link/title/content/summary/author/categories/enclosureUrl/enclosureType/enclosureLength；filterout 无 limit/time/enclosureLength；带示例与说明）、通知/Webhook 的动态 JSON 区域（config/option/data/headers/query，提交前 JSON.parse + 服务端校验错误定位）；敏感字段密码输入/掩码提示“留空或保持掩码不变更”；保存 loading/防重复/Toast/错误关联；删除 `useConfirm` 确认；移动端可用；空/加载/错误三态；i18n 无硬编码。
- **`/custom-queries`**：列表（名称/scope/格式/关联/URL 复制或打开/操作）；创建/编辑抽屉：名称、scope（all/category/feed 条件显示）、分类/订阅多选、格式、AI 两个开关及说明、filter/filterout 共享编辑器；创建成功后展示/复制 `url`（只读，编辑时 URL 只读并支持复制）；删除确认；移动端/暗色/token 样式；英文词条。
- **`/resources`**：列表（名称/URL/类型/体积/状态/hash/时间/操作）；筛选状态/类型/关键词；体积使用格式化；删除确认提示“将删除记录并清理无引用文件”；不展示服务器绝对路径；移动卡片；分页。
- **`/hook-logs`**：列表（类型/状态/状态码/hook/feed/文章数/时间）；筛选类型/状态/hook/feed；详情抽屉展示脱敏后的 headers/data（JSON 格式化/截断提示）与关联文章列表；只读；移动端。
- **i18n**：在 `i18n/config/locale-registry.ts` 的 `LOCALE_MESSAGE_MODULES` 新增模块（建议 `hooks`、`customQueries`、`resources`、`hookLogs`，或统一并入 `features`；实现前按词条规模定稿并同步 `check:i18n`）；`zh-CN`/`en-US` 双语完整、无 raw key；所有 caomei-ui 文案来自组件库 locale；`pages` 无硬编码中文（检查脚本通过）。
- **a11y/验证**：表单 label/错误关联、键盘操作、焦点归还（Drawer/Dialog）、图标按钮可访问名、表格/卡片语义、状态不只靠颜色；axe 无 serious/critical；1440/768/390 无横向溢出；浅/深主题；截图/证据存档 `artifacts/ui-validation/`（gitignored）。

### 4.10 配置项与依赖评估（实施时执行，本规划不安装）

**配置项（建议）**：`RESOURCE_DOWNLOAD_PATH`（默认 `./data/download`）、`RESOURCE_SAVE_DAYS`（30）、`LOG_SAVE_DAYS`（30）、`REVERSE_TRIGGER_LIMIT`（10）、`HOOK_LIMIT_MAX`（10）、`NOTIFICATION_LIMIT_MAX`（5）、`DOWNLOAD_LIMIT_MAX`（5）、`AI_LIMIT_MAX`（3）、`BIT_TORRENT_LIMIT_MAX`（5，修正旧 env 误读）、`ARTICLE_SAVE_DAYS`（用于 filter.time 上限，默认 90）、`CACHE_EXPIRE`（300）；SSRF 见 §4.3；公共 URL 使用 `BETTER_AUTH_URL`（或新增 `PUBLIC_BASE_URL` 并兼容旧 `BASE_URL`，阶段 3 环境映射统一），用于生成 CustomQuery `url`。全部写入 `.env.example`/`docs/usage.md`（实施阶段，不修改现有 `.env`）。

| 依赖 | 用途 | 来源/版本评估 | 备选/注意 |
| :--- | :--- | :--- | :--- |
| `feedsmith` | RSS 2.0 / Atom / JSON Feed 生成 | 旧版 `^3.1.0`，与旧输出契约一致；实施时锁定经验证版本并做供应链审查 | 自写序列化工作量大且需处理 itunes/media/enclosure，优先 `feedsmith` |
| `xregexp` | 旧 filter/filterout/regular 正则语义（Unicode/后向引用等） | 旧版 `^5.1.3`；纯 JS | 原生 RegExp 兼容风险高；统一封装并限制模式长度 |
| `@cao-mei-you-ren/qbittorrent` | qBittorrent WebAPI 客户端 | 旧版 `^1.1.0`；检查维护/版本锁 | 可按真实 API 自实现最小客户端（若依赖评估不通过）；测试全 mock |
| `parse-torrent` | 种子/磁力解析 infoHash/name/size | 旧版 `9.1.5`；检查维护/安全 | 评估是否可用 `torrent-stream`/自实现最小 bencode 解析；需要磁力 URI 构造辅助 |
| `file-type` | 下载资源 MIME 检测 | 旧版 `^21.3.1`；ESM 注意 | 实施时确认 Node 24 兼容与打包体积 |
| `turndown` | 通知 `isMarkdown` 的 HTML→Markdown | 旧版 `^7.2.5` | 仅通知格式化使用；纯 JS |
| `better-bytes` 或自写 `lib/utils/bytes.ts` | `1 GiB` 解析/格式化（filter/BitTorrent/Resource） | 旧版 `^1.2.6`；自写解析器亦简单 | 按供应链最小化原则二选一，测试覆盖单位/小数/非法输入 |
| `push-all-in-one` | 通知渠道 | 已有 `^4.5.1`；旧版固定 4.7.2；实施前核对渠道 key 集合与 API 差异，必要时评估升级并锁版本 | 不修改当前锁文件；渠道列表由 `GET /api/hooks/options` 输出 |
| AI 客户端/分词 | OpenAI 兼容请求与 token 切分 | 建议复用自建 HTTP 客户端，不强制引入 `openai` SDK；token 评估 `gpt-tokenizer` 或近似函数（旧 `gpt-3-encoder` 较老） | 需确认 §8；必须做 mock 测试，响应格式兼容 `text`/`json_object` |
| `lru-cache`（可选） | 自定义查询内存缓存 | 已有简单有界 TTL 实现也可；遵循全局“进程内缓存优先 lru-cache”建议 | 不引入 Redis；若使用需评估版本锁 |

### 4.11 行为差异与安全改进（需在实现/验收中明确）

以下与旧版行为不同，属于安全/正确性修正，需用户确认或在实现中保持旧兼容模式：

1. **Hook 出站默认拦截私网**：旧版已有 SSRF 守卫（默认拦截，env 放行）；新项目 Hook 场景默认拦截私网/元数据，自托管本地 webhook/qBittorrent/本地 OpenAI 需显式开启 `SSRF_ALLOW_PRIVATE_NETWORK=true` 或 CIDR 白名单；与现有 RSS 的 `ALLOW_PRIVATE_FEED_URLS` 分离，避免放宽 feed guard。
2. **Hook 配置密钥脱敏**：旧 API 回传完整密钥；新 GET 返回掩码、PUT 掩码保留原值；CustomQuery `key` 仍仅本人可见且不回显到日志/错误。
3. **反转触发堆栈**：旧版 admin/开发可见堆栈；新默认仅非生产环境输出 stack/cause，生产只输出标题/消息/URL/时间；避免向通知渠道/Webhook 泄漏服务端内部信息。
4. **自定义查询候选集**：旧版先 SQL `take(limit)` 再正则过滤（可能匹配不足）；建议改为在时间窗口内按有界候选集（如最多 1000 篇，或 `ARTICLE_LIMIT_MAX`）查询后过滤再取 limit，结果更符合预期；若要求严格旧行为可保留旧顺序，需确认（§8）。空 `pubDate` 时安全跳过 `toUTCString()` 而非崩溃。
5. **正则校验**：新增非空/可编译/长度校验（保存时 400）；历史数据不合法时运行时跳过并记录警告，避免旧能力因坏配置整体失败。
6. **AI 默认响应格式**：`generateCategory` 默认使用 `json_object`（修正旧版拼出的 `json`）；兼容已存 `responseFormat` 值并映射；token 估算策略按 §8 选择。
7. **HookLog 脱敏/截断**：写入前脱敏敏感 headers/body（`authorization/cookie/token/secret/password/apiKey` 等），截断 8KB；执行前先写 `unknown`，结束后更新状态；`retryCount` 预留给内部重试路径，webhook/notification 不自动重试。
8. **资源文件删除保护**：物理删除前检查是否仍有其他 Resource 引用同一路径/URL（考虑跨用户共享文件场景）；清理下载目录仅限配置目录、排除数据库文件、防止路径穿越。
9. **BitTorrent 自动删除**：旧 `autoRemove` 会删除 qBittorrent 中体积最大的任意种子（可能误删用户手动任务）；新建议仅删除 RSS Impact 管理的资源对应 hash，或默认关闭并要求显式开启；边界见 §8。
10. **通知/查询/日志的枚举文案**：页面使用 i18n key（中英文），API 错误消息保持现有中文硬编码（API 错误本地化仍后置阶段 3，与阶段 1 口径一致）。
11. **旧配置未知字段**：为兼容旧 Hook JSON，配置解析保留未知字段（不静默丢弃导致用户配置丢失），但新写入校验已知字段；日志/响应不回显未知敏感字段（按敏感 key 规则统一处理）。
12. **notification 远程推送校验收紧**：旧版 `remotePushUrl` 使用 `ValidateIf+IsOptional`，`isRemotePush=true` 且缺失时实际不强制；新 schema 要求此时必填 `remotePushUrl`（安全 URL），历史缺省配置由迁移 dry-run/保存校验提示；`remoteForwardKey` 保持可选。

## 5. 切片拆分、文件映射、验收与回滚

### 5.1 2A 数据模型、共享类型与校验（3–4 人日）

| 项 | 内容 |
| :--- | :--- |
| 文件（新增/修改） | 新增 `server/entities/{hook,hook-log,custom-query,resource,daily-count}.entity.ts`；修改 `server/entities/feed.entity.ts`（hooks/customQueries 反向关系，并更新“Hook 关系在 Phase 4 引入”的过时注释）、`server/entities/category.entity.ts`（customQueries 反向）、`server/entities/proxy-config.entity.ts`（可选 hooks 反向）、`server/database/index.ts`（注册实体）；新增迁移 `server/migrations/<timestamp>-AddHookCustomQuerySchema.ts`（生成后 `node scripts/fix-migrations.mjs`）；新增 `lib/hooks/types.ts`、`lib/hooks/constants.ts`、`lib/hooks/filter.ts`、`lib/utils/bytes.ts`；新增 `server/schemas/{hooks,custom-queries,resources}.ts`；新增 `tests/fixtures/legacy/hook-configs.json` |
| 内容 | 6 类 Hook 配置 Zod 校验（默认值、长度、枚举、URL、正则可编译；remotePushUrl 在 `isRemotePush=true` 时必填——相较旧版 `ValidateIf+IsOptional` 实际不强制为收紧行为，旧 fixture 缺失时须在迁移提示/保存校验中标注，remoteForwardKey 保持可选以兼容旧配置）；filter/filterout schema 与纯函数语义；实体关系与索引；迁移双分支（SQLite/PostgreSQL/MySQL 兼容）与 down；旧配置 fixture 可用；`BaseEntity` 时间戳/ID 约定 |
| 验收 | SQLite 迁移从零创建 + 重复执行幂等；实体 CRUD/关系测试通过；filter 语义移植单测通过（对齐旧 `filterArticles` 用例及边界：类别/体积/时间/空 pubDate/limit）；旧 6 类配置样例可通过校验并保留关键字段；`lint`/`typecheck`/`test` 通过；独立 Review Gate Pass |
| 回滚 | revert 提交 + 执行迁移 `down()`（无存量表依赖）；不影响现有表数据；新模型未被业务调用前可安全移除 |

### 5.2 2B 出站安全、通知包装、队列、日志与触发挂点（3–4 人日）

| 项 | 内容 |
| :--- | :--- |
| 文件（新增/修改） | 新增 `lib/outbound/{url-guard,request}.ts`（或扩展 `lib/rss/url-guard.ts` 并保留兼容导出）、`server/services/hook-secret.ts`、`hook-log-sanitize.ts`、`hook-queue.ts`、`hook-engine.service.ts`、`hook-log.service.ts`、`hook-cleanup.service.ts`、`server/tasks/hook-retention.ts`；修改 `server/services/feed-fetch.service.ts`（正常/反转派发挂点）、`nuxt.config.ts`（scheduledTasks 注册）、现有 `lib/rss/fetcher.ts`/url-guard 兼容（如需复用）；新增 `lib/hooks/article-format.ts` 必要部分 |
| 内容 | 共享出站请求（方法/头/查询/体/超时/代理/重定向/流/大小上限）+ 连接时 SSRF 校验 + 私网 env 口径；push-all-in-one 本地/远程 wrapper + SSRF 配置扫描；队列优先级/并发/超时；HookLog 落库（unknown→success/fail）、脱敏/截断；保留清理任务；FeedFetchService 派发正常/反转（失败不影响抓取结果）；密钥掩码工具（供 2C API 使用） |
| 验收 | 单元测试：SSRF 拒绝内网/元数据/IPv4-mapped IPv6/重定向到内网/DNS 解析异常、允许白名单、超时、代理路径（mock）；日志脱敏/截断；密钥掩码/保留；队列优先级/失败隔离；任务清理幂等；FeedFetchService 测试证明抓取失败仍写错误状态且反转只对匹配 Hook 派发、跨用户不触发（移植旧 `triggerHooks 不应触发其他用户的 hook` 用例）；`lint`/`typecheck`/`test` 通过；Review Gate Pass |
| 回滚 | revert 本切片；`hook-retention` 任务移除；无 schema 变更（2A 表可保留空表）；派发挂点可独立回退到纯抓取 |

### 5.3 2C 轻量 Hook、AI Hook 与反转触发（5–6 人日）

| 项 | 内容 |
| :--- | :--- |
| 文件（新增/修改） | 新增 `server/services/executors/{notification,webhook,regular,ai-summary}.executor.ts`、`lib/hooks/token.ts`、`lib/hooks/ai-prompts.ts`（或执行器内常量）、`server/services/hook-notify.ts`；新增 `server/api/hooks/{index.get,index.post,options.get,[id].get,[id].put,[id].delete}.ts`、`server/api/hook-logs/{index.get,[id].get}.ts`；新增 `server/services/hook-crud.service.ts`（或复用 API 服务层） |
| 内容 | 通知/Webhook/正则/AI 四类执行器 + 反转通知/Webhook；Hook CRUD/options 与 HookLog 只读 API（归属、脱敏、分页、关联校验、删除级联/日志置空）；Hook 表单所需 options（push 类型列表等）；反转限流与消息构造；AI mock 调用/摘要/分类写回；正则替换；错误隔离 |
| 验收 | 单测/集成：过滤后触发、优先级、通知合并/逐条/分段/Markdown/远程/等待 AI summary、Webhook 方法/头/体/query/超时/响应截断/错误日志、反转触发限流/仅 reversed/堆栈脱敏、正则替换/非法正则、AI 摘要/分类/分段/JSON 解析/失败回滚、密钥不泄漏、Hook CRUD 401/跨用户/关联越权/掩码保留/删除级联；旧样例配置通过 API 校验；API 集成测试通过；Review Gate Pass |
| 回滚 | revert 本切片 + API 路由移除；Hook 表保留空/不触发；不影响 2A/2B 已有派发基础（回退时移除执行器注册）；无破坏性数据变更 |

### 5.4 2D 下载 / BitTorrent Hook 与资源服务（4–6 人日）

| 项 | 内容 |
| :--- | :--- |
| 文件（新增/修改） | 新增 `server/services/resource.service.ts`、`server/services/executors/{download,bit-torrent}.executor.ts`、`lib/outbound/download.ts`（或 request 流式能力）、`server/api/resources/{index.get,[id].get,[id].delete}.ts`；修改 `hook-engine.service.ts` 注册执行器、`hook-cleanup.service.ts` 复用资源清理；必要时新增磁力/字节解析 helper；`resources` 类型选项来源 |
| 内容 | 下载执行器（URL 提取/后缀匹配/流式落盘/hash/mime/skipHashes/同 URL 去重/跨用户复用记录/失败记录）；BitTorrent 执行器（qBittorrent 客户端、magnet/种子、体积/磁盘/自动删除、轮询更新、状态映射）；ResourceService（列表/详情/删除与文件引用保护/保留清理）；资源 API（用户隔离、不返回物理路径、删除安全） |
| 验收 | 本地 mock 文件服务端与 mock qBittorrent：下载成功/失败/超时/超限/SSRF/跳过哈希/重复 URL/跨用户复用；BitTorrent 仅处理 bt 附件/magnet/种子/去重/超体积/低磁盘/轮询/autoRemove 边界/mock 异常；Resource API 401/跨用户/删除无引用才删文件/清理不删 db/路径安全；所有测试不访问外部网络；Review Gate Pass |
| 回滚 | 关闭/移除执行器注册与 `/api/resources` 路由；删除的物理文件不可自动恢复（回滚前无生产运行，测试目录隔离）；迁移表保留；`RESOURCE_DOWNLOAD_PATH` 配置可选 |

### 5.5 2E 自定义查询服务、输出与 CRUD/公开接口（4–5 人日）

| 项 | 内容 |
| :--- | :--- |
| 文件（新增/修改） | 新增 `lib/custom-query/{data-item,serializers}.ts`、`server/services/custom-query.service.ts`、`server/services/custom-query-cache.ts`、`server/api/custom-queries/{index.get,index.post,[id].get,[id].put,[id].delete}.ts`、`server/api/custom-query/rss/[id].get.ts`；`server/schemas/custom-queries.ts`（2A 已建则完善） |
| 内容 | 自定义查询 CRUD（scope/format/AI 开关/filter/filterout/关系归属/key 生成不可变/URL 派生/缓存失效）；查询解析（userId/scope/time/filterlimit 候选窗口）；三种输出序列化（feedsmith，旧版头与字段契约）；公开 key 路由（恒定时间比较、无 envelope、错误码、缓存）；`articleToDataItem` 空 pubDate 安全 |
| 验收 | 单测/API 集成：三种格式输出结构、精确 Content-Type、URL `.../api/custom-query/rss/:id?key=...`、key 缺失/错误/不存在 400/403/404、scope 过滤、filter/filterout、时间/limit、AI 开关、空 pubDate、跨用户隔离、CRUD 401/越权/关系归属/掩码无需、更新/删除清缓存；旧版输出夹具/契约断言；Review Gate Pass |
| 回滚 | revert 本切片；公开路由移除后旧 URL 返回 404（尚未迁移用户数据，不影响存量）；新表保留；无外键破坏 |

### 5.6 2F 页面、导航、i18n、E2E 与浏览器验证（4–5 人日）

| 项 | 内容 |
| :--- | :--- |
| 文件（新增/修改） | 新增 `pages/{hooks,custom-queries,resources,hook-logs}.vue`；新增 `components/hooks/{hook-list,hook-form-drawer,hook-config-fields,hook-filter-fields}.vue`（或按类型拆分子组件）、`components/custom-queries/{custom-query-list,custom-query-form-drawer}.vue`、`components/resources/resource-list.vue`、`components/hook-logs/{hook-log-list,hook-log-detail-drawer}.vue`；新增共享筛选字段组件；修改 `components/layout/app-sidebar.vue`、`i18n/config/locale-registry.ts` 及 `i18n/locales/{zh-CN,en-US}/*.json`；新增 `tests/e2e/{hooks,custom-queries,resources-logs}.spec.ts`，扩展 `tests/e2e/a11y-theme-i18n.spec.ts` / `visual-evidence.spec.ts`；修改 `docs/usage.md`（实施阶段，记录功能/配置/已知限制） |
| 内容 | 4 个页面的列表/移动卡片/表单/校验/三态/Toast/Confirm/权限跳转/暗色/响应式/a11y/i18n；共享 filter/filterout 可读编辑；JSON 配置区域与掩码提示；CustomQuery URL 展示/复制；HookLog 详情脱敏展示；Resource 删除确认；侧栏入口与词条；E2E mock 本地 webhook/文件/RSS 服务并验证真实触发流程 |
| 验收 | `pnpm run lint`/`typecheck`/`build`/`test`/`check`/`lint:md`/`docs:build` 通过；`test:e2e` 覆盖 4 页面关键流程（创建/编辑/删除/校验/权限/自定义查询输出 URL 访问/日志查看/资源删除）；3 视口（1440/768/390）× 浅/深 × zh-CN/en-US 无横向溢出（矩阵抽样按 UI 规范记录）；axe 无 serious/critical；截图/证据存 `artifacts/ui-validation/`；独立 Review Gate Pass；更新 `docs/usage.md` 与规划状态 |
| 回滚 | 页面/组件/词条按提交 revert；API/服务已在 2C–2E 可独立保留；不影响阶段 1 页面；删除导航入口即可隐藏（路由 404）；无数据破坏 |

## 6. 测试、验证矩阵与 Review Gate

### 6.1 分层测试范围

- **纯逻辑单测（Vitest）**：filter/filterout 全部字段与边界、字节解析、article format（Markdown/纯文本/仅摘要/AI 合并/分段）、data-item（空 pubDate/无正文/附件/AI 开关）、serializers（RSS/Atom/JSON 快照与字段）、token 切分、密钥掩码/恢复、日志脱敏截断、URL guard（IPv4/IPv6/mapped/元数据/私网/白名单/重定向/超时）。
- **服务/执行器测试**：使用本地 HTTP mock server（webhook/download/AI/通知远程）与注入 mock qBittorrent/push-all-in-one；覆盖 6 类执行器成功/失败/超时/过滤/队列隔离/日志落库；HookEngine 正常/反转/限流/跨用户不触发；ResourceService/缓存/清理。
- **API 集成测试（`@nuxt/test-utils/e2e` 或现有 API 测试风格）**：临时 SQLite 库 + 迁移；覆盖所有新 API 的 401、校验 400、404/越权、CRUD、掩码保留、关联归属、删除级联、公开 RSS key/格式/缓存、HookLog/Resource 只读/删除。每个 API 测试文件独立数据库或幂等夹具，避免与现有 `rss-api-e2e.db` 冲突。
- **Playwright E2E/a11y**：`tests/e2e/` 新页面流程（本地 fixture RSS + 本地 mock webhook/文件服务；如涉及 SSRF 本地地址，测试 env 显式开启 Hook 私网放行开关，测试仅临时库）；扩展 axe 扫描与视觉截图；保持现有 3 视口配置与 `E2E_SKIP_BUILD` 兼容。
- **旧契约回归**：从旧仓库 `rss-helper.test.ts`、`tasks.service.test.ts`、`notification.test.ts`、`custom-query.controller.test.ts` 抽取语义用例移植（Mock 适配）；准备旧 Hook/CustomQuery JSON fixture 验证解析与重存不丢失关键字段。
- **外部服务原则**：所有测试 mock 外部网络/第三方服务，不访问真实生产服务；测试密钥仅用于临时测试库。

### 6.2 静态与构建门禁（每切片至少执行）

- `pnpm run lint`（0 error；警告 ≤ 现有上限）、`pnpm run typecheck`、`pnpm run check`（UI 残留与 i18n parity）、`pnpm lint:md`（涉及文档时）、`pnpm run test`（受影响范围；涉及 Hook 引擎/数据模型/API/权限时按测试规范全量运行）、`pnpm run build`；涉及样式时 `pnpm run lint:css` 对应范围。
- **最终阶段收口**：全量 `test`、`build`、`test:e2e`、`test:a11y`、`lint`、`typecheck`、`check`、`lint:md`、`docs:build`；作为证据记录范围与实际覆盖边界（PostgreSQL 若本地无实例，记录 SQL 静态核对/未实测边界并在阶段 3 迁移前补测）。
- **Review Gate**：每切片完成后由独立 reviewer（项目 `.github/skills/code-quality-auditor/SKILL.md` / `code-auditor` 规则，不允许实现者自审）审查；记录写入 `artifacts/review-gate/<date>-phase2-<slice>.md`（gitignored），必须 Pass 才能提交/进入下一阶段；若改动规模超过提交阈值（>10 文件或 >800 行新增），需在提交说明/Review 记录中声明拆分依据。

### 6.3 证据路径与提交规范

- 代码与测试随切片本地提交，中文 Conventional Commits（`feat(hooks)`、`feat(custom-queries)`、`feat(resources)`、`test(...)`、`docs(...)` 等）；**不 push**（无用户明确要求）。
- 浏览器验证截图/命令输出存 `artifacts/ui-validation/<date>-s2-*/`（gitignored）；Review Gate 记录存 `artifacts/review-gate/`；不提交 `.env`、不提交凭据/真实密钥、不改 `AGENTS.md`。

## 7. 前置条件、风险与回滚

### 7.1 执行前置条件（阶段 2 正式立项时确认）

1. 用户确认本规划与 §8 待确认项；正式登记阶段 2 任务到 `todo.md`（本轮不登记、不开始实现）。
2. 阶段 1 已完成（事实：HEAD `d8c64cf`；caomei-ui/i18n/Playwright 基线可用）。
3. 实施环境：CI/Docker 为 Node 24；本地实施前须确认 Node 24（当前默认 shell 可能为 Node 26，而 `better-sqlite3@12.6.2` 原生二进制按 Node 24 ABI 安装，Node 26 下可能出现 `ERR_DLOPEN_FAILED`），或按当前 Node 重建原生依赖并记录 `node -v`；准备临时 SQLite 测试库、Playwright Chromium；无需 Docker、无需真实外部服务/网络。
4. 依赖新增按 `.github/skills/code-quality-auditor` 供应链审查流程评估并锁定版本（实施时安装，不在本轮安装）；`push-all-in-one` 渠道集合先核对。
5. 旧版 Hook/CustomQuery 样例（脱敏）或按旧模型构造 fixture 供兼容测试；不读取/复制真实用户密钥。
6. 如选择 PostgreSQL 本地验证，准备临时容器/实例；否则在验收记录中明确未实测边界。

### 7.2 Docker `scripts/minify-docker.mjs` 前置结论与建议

- **结论**：阶段 2 **不以其为前置**；登记为阶段 3D 前独立前置任务（或与 2A 并行的独立任务），不得阻塞 Hook/自定义查询开发与 CI 验证。
- **理由**：阶段 2 验收完全基于本地/CI Node 构建与测试（`pnpm run build/test/test:e2e` 不经过 Dockerfile）；当前 Docker 问题不止缺文件（`CMD` 模板占位符 `<%= mainFile %>`、旧 NestJS 入口 minify 逻辑与 Nuxt `.output` 不匹配、`docker.yml` 未运行容器冒烟），需要独立设计并验证容器启动、数据库迁移、SQLite/下载目录卷与健康检查，混入阶段 2 会造成范围膨胀与阻塞。
- **建议修复方向（阶段 3D 独立任务验收）**：改用 Nuxt 自包含构建产物（builder 构建后复制 `.output/server` 等，`CMD ["node", ".output/server/index.mjs"]`）或重写适配 Nuxt 的 minify 脚本；移除 `<%= mainFile %>` 占位符与不存在脚本引用；补充 `docker build` + `docker run` 冒烟（`/api/health`、迁移、可选 RSS 抓取/Hook 闭环、下载目录挂载权限）；验证 `docker.yml` 构建/推送策略。具体验收在阶段 3D 文档中另行登记，不修改本轮文档范围外文件。

### 7.3 风险与缓解

| 风险 | 影响 | 缓解/验收 |
| :--- | :--- | :--- |
| SSRF 绕过（重定向/DNS rebinding/IPv6 mapped/代理） | 高：可探测内网/云元数据/本地服务 | 共享守卫连接时校验 + 每跳重定向校验 + 默认拒绝私网/元数据 + 单测/集成测试；私网放行必须显式 env；日志脱敏；与现有 feed guard 回归测试 |
| 密钥泄漏（Hook 配置/日志/错误响应/前端） | 高：推送 token、AI key、qBittorrent 密码 | GET 掩码 + PUT 保留语义；日志递归脱敏/截断；错误只返回摘要；测试断言响应/日志不含明文；前端密码输入/掩码提示 |
| 跨用户数据访问（关联/查询/日志/公开 RSS） | 高：泄露他人订阅/文章/配置 | 所有查询按 userId 过滤；写入校验关联归属；执行时二次校验；公开 RSS 仅查查询所有者文章；双用户 API/E2E 测试 |
| 正则 ReDoS/非法正则/空正则破坏正文 | 中高：CPU 占用/数据损坏 | 限制长度、保存时编译校验、空正则拒绝；历史坏配置运行时跳过并记录；不信任外部输入；必要时评估执行时间限制 |
| 外部依赖（feedsmith/xregexp/qBittorrent/parse-torrent/turndown/file-type 等）兼容/供应链/打包 | 中高 | 实施前供应链评估、锁版本、锁定后 `frozen-lockfile`；外部服务全部 mock；关注 ESM/CJS 与 Nitro 打包；不满足则替代方案（自写最小实现） |
| `push-all-in-one` 版本差异（4.5.1 vs 旧 4.7.2） | 中：渠道类型/参数不齐 | 实施前核对类型/命名空间/运行行为，必要时升级并记录；options 由服务端返回；测试 mock wrapper 与至少本地验证 |
| AI 费用/超时/输出异常 | 中：成本与文章数据污染 | 并发限制、最小正文长度/只空摘要开关、超时、分段上限、失败不写坏数据；测试 mock；日志脱敏；不自动无限重试 |
| BitTorrent/下载自动删除误删文件 | 中高：磁盘/他人种子风险 | 自动删除仅限受管资源或默认关闭（待确认）；路径/体积/磁盘/超限校验；下载目录隔离；删除文件引用保护；测试不访问真实 qBittorrent；UI 警示 |
| 进程内队列/缓存重启丢失、多实例重复执行 | 中：任务丢失/缓存不一致/清理重复 | 记录单实例假设与已知限制；清理幂等；HookLog 先落 unknown 保留线索；后续多实例再引入外置队列/Redis（非阶段 2）；文档说明 |
| 旧版行为差异（候选集、默认 AI 格式、反转堆栈等）导致预期不一致 | 中：迁移/兼容反馈 | §4.11 明示并在待确认项定稿；旧配置 fixture + 契约测试；阶段 3 迁移 dry-run 报告；不隐藏差异 |
| 迁移双引擎（SQLite/PostgreSQL/MySQL）兼容 | 中：迁移失败 | 沿用 `fix-migrations.mjs`/双分支惯例；SQLite 本地全量执行 + PG 可行时实测；避免数据库特有函数；迁移与实体测试 |
| 范围膨胀（6 类 Hook + 4 页面 + AI + 媒体 + 日志） | 高：延期/质量下降 | 严格 2A–2F 切片顺序与独立 Review Gate；先交付 notification/webhook/regular/AI（2C），媒体次之（2D）；不静默删功能，阻塞项登记 backlog |
| 文档/规划漂移 | 中：状态不一致触发 Review Gate Reject | 本轮只更新指针不改阶段状态；实现后按切片更新 `docs/usage.md`/规划/Review 记录，独立 Review Gate 后再标完成 |
| 阶段 1 既有遗留（Playwright Chromium、API 错误消息本地化、Docker、传递依赖版本、2 项 stylelint） | 中低：不在阶段 2 新增阻塞 | 延续记录边界；不扩大阶段 2 修复范围；Docker 独立前置；新页面补足 Chromium/a11y/无溢出证据 |

### 7.4 回滚策略

- 每切片独立提交、可单独 revert；新增实体/表仅增量迁移，`down()` 可回滚且不修改现有表结构（仅新增连接表/索引/实体关系；Feed/Category 反向关系不落库列）。
- 2B 派发挂点在 `FeedFetchService` 中用独立服务调用并完整捕获异常，revert 2B 即恢复纯抓取；2C–2E API/路由各自独立；2F 页面/导航独立可 revert。
- 测试/临时数据库与下载目录使用临时路径（`test/.tmp/` 等），回滚不影响生产数据；`RESOURCE_DOWNLOAD_PATH` 清理任务仅清理配置目录内文件。
- 若阶段 2 上线前发现阻塞，不迁移旧用户数据（迁移在阶段 3），保持旧实例运行；阶段 2 可整体 revert 至 `d8c64cf` 基线，不改变现有阶段 1 交付。

## 8. 待用户确认项（实施前定稿）

1. **Docker 前置时机**：确认不将 Docker `scripts/minify-docker.mjs`/`Dockerfile` 修复作为阶段 2 前置，而是作为阶段 3D 前独立前置任务（或是否希望与 2A 并行单独立项）？
2. **Hook 出站私网策略**：是否采用 §4.3 的 `SSRF_GUARD_ENABLED`/`SSRF_ALLOW_PRIVATE_NETWORK`/`SSRF_ALLOWED_CIDRS`/`SSRF_BLOCKED_CIDRS` 与现有 `ALLOW_PRIVATE_FEED_URLS` 分离的口径（默认拦截私网；本地 qBittorrent/本地 OpenAI/webhook 需显式放行）？
3. **新依赖与版本**：是否同意按下表/实施时评估结果引入 `feedsmith`、`xregexp`、`@cao-mei-you-ren/qbittorrent`、`parse-torrent`、`file-type`、`turndown`、`better-bytes`（或自写 bytes helper），并核对/必要时升级 `push-all-in-one`；AI 客户端优先自建 HTTP（不强制 `openai` SDK），token 估算采用 `gpt-tokenizer` 还是近似函数？实现前先完成供应链审查并锁版本。
4. **Hook 日志范围**：保持旧语义仅记录 notification/webhook 到 `HookLog`（`hook_log` 表）并可扩展 `retryCount`，还是希望 6 类 Hook 全部记录执行日志（会增加表/页面/查询字段）？建议先保持旧语义，其他类型走应用日志。
5. **自定义查询候选集与兼容口径**：建议修正旧版“先 take 再过滤”的候选集问题（时间窗口内有界扫描后过滤再取 limit）并安全处理空 `pubDate`；是否接受此行为改进（推荐），还是要求严格旧版顺序？
6. **BitTorrent 自动删除与下载大小限制**：建议 `autoRemove` 仅删除 RSS Impact 受管资源（或默认关闭/显式确认）并增加可配置下载单文件大小上限（如 `RESOURCE_MAX_FILE_SIZE`，默认值待定，0 可禁用）；是否接受该安全收敛？
7. **反转触发错误详情**：建议生产环境仅输出 feed URL/错误名称/消息/时间，不发送 stack/cause（仅非生产输出）；是否接受与旧版 admin 可见的差异？
8. **正式立项时机**：确认是否在用户审阅本草案后另开实施任务，按 2A→2F 顺序推进（本轮不登记正式执行、不改运行代码/依赖、不 push）。

## 9. 本轮执行范围与下一步

- **本轮仅文档**：新增本规划草案；更新 `docs/plan` 中相关草案/`backlog.md`/`todo.md` 的**指针**（明确阶段 2 未立项执行，不新增正式执行任务），不改运行代码、不改依赖/锁文件、不改 `AGENTS.md`/规范文件、不 push。
- **文档门禁**：运行 `pnpm exec lint-md` 对变更文档检查与修复、`pnpm run docs:build`、`git diff --check`。
- **独立 Review Gate**：由独立 reviewer 按 `.github/skills/code-quality-auditor/SKILL.md` 审查本规划与指针更新，记录写入 `artifacts/review-gate/2026-12-21-phase2-hook-custom-query-implementation-plan.md`；未 Pass 不提交。
- **完成后**：本地中文 Conventional Commit（`docs(plan): ...`），不 push；调用 `local-super-agent-project.report` 汇报（task_id `tsk_a53e5cf1-23c2-4c2b-b555-3afab6a5e009`，含规划文档、指针更新、文档检查、Review Gate 与待确认点证据）。
- **下一步**：用户确认本草案与 §8 待确认项后，另开实施任务按 2A → 2B → 2C → 2D → 2E → 2F 推进，并将阶段 2 正式登记到 `todo.md`；在此之前不进入实现、不安装依赖。

## 10. 证据索引（只读盘点）

- 本仓库：`package.json`、`nuxt.config.ts`、`server/database/index.ts`、`server/entities/{base,feed,article,category,proxy-config,user}.entity.ts`、`server/services/{feed-fetch,feed-scheduler}.service.ts`、`server/tasks/rss-fetch.ts`、`server/utils/{session,validate,api-response,errors}.ts`、`server/api/**`、`lib/rss/{url-guard,fetcher,constants,types}.ts`、`components/layout/app-sidebar.vue`、`i18n/config/locale-registry.ts`、`tests/e2e/**`、`Dockerfile`、`.github/workflows/{test,docker}.yml`、`docs/plan/{migration,roadmap,todo,backlog}.md`、`docs/design/database.md`、`docs/standards/{api,security,testing,planning}.md`、`artifacts/review-gate/2026-12-21-s1.2-s1.4-phase1-closeout.md`。
- 旧后端（只读）：`/root/projects/rss-impact-server/src/controllers/{hook,custom-query,webhook-log,resource,daily-count,feed}/*.controller.ts`、`src/db/models/{hook,webhook-log,custom-query,resource.entiy,daily-count,feed,category,acl-base,base}.entity.ts`、`src/models/{notification-config,webhook-config,download-config,bit-torrent-config,ai-config,regular-config,filter.dto,filter-out.dto}.ts`、`src/services/tasks/tasks.service.ts`（`triggerHooks`、`notificationHook`、`webhook`、`downloadHook`、`bitTorrentHook`、`aiHook`、`regularHook`、`reverseTriggerHooks`、`dailyCountByDate`、保留清理）、`src/utils/{rss-helper,helper,queue,notification,request-log,ssrf-guard,check}.ts`、`src/views/{rss,atom,json}.ts`、`src/constant/{hook,custom-query}.ts`、`src/app.config.ts`、`src/services/tasks/tasks.service.test.ts`、`src/utils/rss-helper.test.ts`、`src/utils/notification.test.ts`、`test/app.e2e-test.ts`、`scripts/minify-docker.js`、`package.json`。
- 旧前端（只读）：`/root/projects/rss-impact-web/src/views/data/{Hook,CustomQuery,WebhookLog,Resource}.vue`、`src/router/index.ts`、`src/api/api.ts`。
- 旧数据 schema（只读）：`/root/projects/rss-impact-server/data/database.test.sqlite` 的 `sqlite_master`（`hook`/`webhook_log`/`custom_query`/`resource`/`daily_count` 及连接表 `feed_hooks_hook`/`custom_query_categories_category`/`custom_query_feeds_feed`/`webhook_log_articles_article`）。
