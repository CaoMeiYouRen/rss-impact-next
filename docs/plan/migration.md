# RSS Impact Next 迁移方案

> **状态更新（2026-12-24）**：新定位阶段 1（S1.0–S1.4）与阶段 2（2A–2F）已完成并独立 Review Gate Pass；旧版 Hook、自定义查询、下载/BitTorrent/AI、资源、OPML、批量已读等能力已迁移。阶段 3 已于 2026-12-24 获用户授权正式立项（方案 B，3S-A/3S-B/3A/3B/3C/3D 全部完成，阶段 3 收口，Review Gate 复审收口见 `artifacts/review-gate/`），规划见 [阶段 3 实施规划（2026-12-24）](./drafts/2026-12-24-phase3-admin-migration-delivery-implementation-plan.md)；阶段 4（页面抓取阶段 A + 仓库卫生 D）已于 2026-12-30 完成并归档（A1–A6/D1/D3 完成；D2/D4/D5 待裁定；详见 `todo-archive.md`）；旧库 ID 按 §7 推荐默认 A（保留旧数值 ID 作为字符串主键）实现，真实生产旧库迁移仍需人工在备份副本上执行（真实 OIDC 凭据/正式发布授权同样待人工确认）。

## 1. 概述

本文档是 `rss-impact-next` 从旧版 `rss-impact-web` + `rss-impact-server` 迁移全部能力的功能对照与实施依据，用于保证迁移过程中不遗漏旧版功能、不偏离路线图。

> 参考来源：
>
> - `rss-impact-server/docs/functionality-analysis.md`（旧版后端功能分析）
> - `rss-impact-server/docs/functionality-analysis-web.md`（旧版前端功能分析）
> - `rss-impact-server/README.md`、`rss-impact-web/README.md`（旧版能力清单）

## 2. 迁移目标与原则

### 2.1 目标

- 在 Nuxt 4 全栈架构下完整迁移旧版核心能力：RSS 订阅、Hook 自动化引擎、多用户体系。
- 补齐旧版差异化能力：自定义查询转 RSS、反转触发、正则替换、全文抓取、代理配置等。
- 提升工程质量：统一响应、类型安全、测试覆盖、可观测性。

### 2.2 原则

1. **功能不遗漏**：以本迁移矩阵为准，逐项核对旧版能力，禁止因重构而静默丢弃功能。
2. **阶段渐进**：按 [路线图](./roadmap.md) 的阶段分批迁移，每阶段可回归、可验收。
3. **数据兼容**：新库表字段尽量对齐旧版语义，OPML 等导出格式保持兼容。
4. **差异优先**：旧版核心差异化能力（Hook 引擎、自定义查询）优先保障，避免"改壳丢核"。

## 3. 旧版能力清单

### 3.1 后端模块（旧版 NestJS）

| 模块 | 能力说明 |
|------|----------|
| feed | 订阅源 CRUD、cron 抓取频率、全文抓取开关、手动刷新 |
| category | 分类 CRUD、未分类兜底、导入时自动建分类 |
| article | 文章查询、删除、标记已读 |
| hook | Hook CRUD、6 类 Hook 配置、触发条件与排除规则 |
| webhook-log | Webhook / 通知执行日志查询 |
| custom-query | 自定义查询 CRUD，输出 RSS 2.0 / Atom / JSON Feed |
| daily-count | 日抓取/触发统计 |
| proxy-config | 代理配置 CRUD（HTTP/HTTPS/SOCKS） |
| resource | Hook 下载资源管理（文件删除） |
| system | 系统信息（OS、Git 版本等） |
| user | 用户管理（管理员）、初始化管理员与演示账号 |
| auth | 注册、登录、会话管理、Auth0/OIDC 第三方登录 |
| acl-crud | 通用 CRUD 框架（Avue 驱动） |

### 3.2 前端页面（旧版 Vue3 + Avue）

| 页面 | 路由 | 归属 |
|------|------|------|
| 登录 / 注册 / 个人中心 | `/login` `/register` `/personal` | 用户认证 |
| 订阅管理 / 分类 / 文章 | `/feed` `/category` `/article` | RSS 订阅管理 |
| Hook 管理 / Webhook 日志 | `/hook` `/webhook-log` | Hook 引擎 |
| 自定义查询 | `/custom-query` | 数据查询 |
| 代理配置 / 资源管理 | `/proxy-config` `/resource` | 系统配置 |
| 用户管理 / 系统 / 日统计 | `/admin/user` `/admin/system` `/admin/daily-count` | 管理员 |
| 首页 / 文档 / 关于 / 404 | `/` `/docs` `/about` `/404` | 其他 |

### 3.3 Hook 类型（旧版）

| Hook 类型 | 能力说明 |
|-----------|----------|
| notification | 基于 push-all-in-one 的推送（Server 酱、自定义邮件、钉钉机器人、企业微信机器人），支持 markdown |
| webhook | 全部 HTTP 方法调用，自定义 Payload 与 Header |
| download | 资源下载，md5 过滤、后缀名过滤 |
| bitTorrent | qBittorrent 自动下载，体积过滤，`mediaContent` tag 支持 |
| aiSummary | OpenAI 兼容模型，AI 总结、总结后推送、生成/翻译 RSS 分类 |
| regular | 正则替换正文内容，可用于替换链接为代理地址 |

## 4. 功能迁移矩阵

> 状态说明：`已迁移` / `部分完成`（仅部分能力已交付，其余待规划）/ `规划中（待实施）`（对应 [路线图](./roadmap.md) 阶段；阶段 3 已立项，3S-A/3S-B/3A/3B/3C/3D 全部完成，阶段 3 收口）。

| 旧版功能 | 目标阶段 | 状态 | 备注 |
|----------|----------|------|------|
| 工程基础设施（多环境配置、统一响应、错误处理） | Phase 1 | 已迁移 | `server/utils/config.ts`、`api-response.ts`、`error-handler.ts` |
| 数据库多引擎（SQLite/MySQL/Postgres） | Phase 1 / 3C | 已迁移 | TypeORM + `CustomColumn` 兼容层；3C 在真实容器（postgres:16-alpine / mysql:8.4）验证新版迁移与迁移 CLI（MySQL 迁移分支使用反引号标识符与 url/guid 前缀索引） |
| 用户认证（注册/登录/会话） | Phase 1 / 3B | 已迁移 | Better-Auth，`/api/auth/*`；3B 完成可选 OIDC/Auth0 第三方登录（`genericOAuth` + 环境变量开关，未配置保持仅密码登录）与个人资料名称编辑 |
| UI 基础框架（caomei-ui、布局、暗黑模式、i18n、a11y） | 新定位阶段 1 | 已迁移 | `caomei-ui@1.9.0` + `@lucide/vue` + `@nuxtjs/i18n` + Playwright/axe；PrimeVue 已移除 |
| 后台任务骨架（Nitro Tasks + 日志） | Phase 1 | 已迁移 | `server/tasks/*`（含 rss-fetch / hook-retention） |
| 用户/会话/账户数据模型 | Phase 1 | 已迁移 | `server/entities/*`；`Account` 预留 OIDC 绑定 |
| 分类 / 订阅源 / 文章数据模型 | Phase 2 | 已迁移 | `server/entities/{category,feed,article,proxy-config}.entity.ts`，含采集状态字段与索引 |
| 订阅源 / 分类 / 文章 API（CRUD、手动刷新、已读） | Phase 2 | 已迁移 | `server/api/{feeds,categories,articles}/`，统一响应 + zod 校验 + 用户隔离 |
| 代理配置 API（HTTP/HTTPS/SOCKS 类型） | Phase 2 | 已迁移 | `server/api/proxy-configs/`，协议白名单校验 |
| RSS 拉取与解析（rss-parser、去重、GUID 唯一） | Phase 2 | 已迁移 | `lib/rss/` 解析/去重（GUID URL 优先 + 内容哈希兜底） |
| 自动抓取全文（无需配置 CSS 查询器） | Phase 2 | 已迁移 | `lib/rss/fulltext.ts`（jsdom 提取 + DOMPurify XSS 过滤） |
| 抓取 cron 频率配置（5 分钟 ~ 每天） | Phase 2 | 已迁移 | `lib/rss/constants.ts` 对齐旧版 `RssCron`，`server/services/feed-scheduler.service.ts` |
| 抓取代理支持 | Phase 2 | 已迁移 | `lib/rss/fetcher.ts`（http CONNECT 隧道 + socks SocksClient） |
| 阅读体验（列表视图、批量已读、收藏） | 新定位阶段 1 / 待确认 | 部分完成 | 列表/筛选/详情/批量已读已迁移（阶段 1）；收藏状态同步与 J/K 快捷键未实现 |
| OPML 1.0/2.0 导入导出（含多级分类） | 新定位阶段 1 | 已迁移 | `lib/rss/opml.ts`；支持多级分类（深度上限 6、最多 2000 条） |
| 自定义查询 → RSS/Atom/JSON 输出 | 新定位阶段 2 | 已迁移 | 2E：有界候选集、RSS 2.0/Atom/JSON Feed、公开 `/api/custom-query/rss/:id?key=`、内存 TTL 缓存 |
| Hook 规则引擎（触发条件 + 排除规则） | 新定位阶段 2 | 已迁移 | 2B/2C：`lib/hooks/filter` 与执行引擎，标题/作者/分类等 filter/filterout |
| Webhook Hook（全部 HTTP 方法） | 新定位阶段 2 | 已迁移 | 2B/2C：支持自定义方法的 Webhook 执行器与 HookLog |
| Notification Hook（push-all-in-one） | 新定位阶段 2 | 已迁移 | 2B/2C：push-all-in-one 包装、远端转发/合并/分段/摘要等待 |
| 正则替换 Hook | 新定位阶段 2 | 已迁移 | 2C：旧版 `regular` 语义 |
| 反转触发（RSS 源出错时触发） | 新定位阶段 2 | 已迁移 | 2B/2C：`reverseTriggerHooks` 语义与限流 |
| Hook 执行日志与重试（指数退避） | 新定位阶段 2 | 已迁移 | 2B：HookLog 脱敏/截断、保留清理；通知/AI 重试上限等残余见阶段 3S-A |
| 下载 Hook（md5/后缀过滤） | 新定位阶段 2 | 已迁移 | 2D：流式下载、MD5/MIME、后缀过滤、`RESOURCE_MAX_FILE_SIZE` |
| BitTorrent Hook（qBittorrent、体积过滤） | 新定位阶段 2 | 已迁移 | 2D：qBittorrent 最小 WebAPI 客户端、体积过滤、受管 `autoRemove` |
| AI Hook（总结、总结后推送、分类生成/翻译） | 新定位阶段 2 | 已迁移 | 2C：OpenAI 兼容自建 HTTP、token 近似切分、通知等待摘要与分类生成 |
| 资源管理（下载文件管理） | 新定位阶段 2 | 已迁移 | 2D：ResourceService、`/api/resources` 只读/删除、清理任务 |
| 日统计（Daily Count） | 新定位阶段 3A | 已迁移（3A 完成） | 2A 实体/迁移；3A 完成 `DailyCountService` 聚合/幂等重算、每日 01:00 任务、`/api/admin/daily-count` 与 `/admin/daily-count` 页面；3C 完成真实 PG/MySQL 迁移验证 |
| 系统管理（OS 信息、用户管理） | 新定位阶段 3A | 已迁移（3A 完成） | 3A 完成 `/admin/users`、`/admin/system`、`/api/admin/*`（admin-only）、用户 CRUD/保护/脱敏、系统信息脱敏、SQLite VACUUM、空订阅清理 |
| Auth0 / OIDC 第三方登录 | 新定位阶段 3B | 已迁移（3B 完成） | 3B 采用 Better-Auth `genericOAuth`（OIDC discovery，Auth0 由 issuer 派生）；环境变量可选开关、mock provider 测试；禁止按邮箱自动合并；真实 IdP 凭据联调待部署验证 |
| Redis 缓存 | 未排期 | 规划中（待裁定） | 当前 CustomQuery 使用单实例内存 TTL 缓存；多实例共享缓存/限流待后续裁定（阶段 3 默认不纳入） |
| Docker 部署与 CI/CD 质量门禁 | 新定位阶段 3D | 已迁移（3D 完成） | Dockerfile/Compose 加固（只读根+tmpfs、能力收敛、资源限制、卷）、容器冒烟与备份恢复演练脚本、反向代理/升级回退/发布 checklist 文档；CI 4 工作流已落地；不自动发布（首个发布待用户授权） |

## 5. 数据模型映射

> 完整字段定义、雪花 ID 策略与迁移步骤见 [数据库设计文档](../design/database.md)。

| 旧版实体 | 新版实体 | 阶段 | 说明 |
|----------|----------|------|------|
| User | `User` | Phase 1 | 已迁移，含角色字段 |
| Session | `Session` | Phase 1 | 已迁移 |
| Account（OAuth） | `Account` | Phase 1 | 已迁移，预留给 OIDC |
| Category | `Category` | Phase 2 | 已迁移 |
| Feed | `Feed` | Phase 2 | 已迁移，含 cron、全文抓取开关 |
| Article | `Article` | Phase 2 | 已迁移，含 GUID 索引 |
| ProxyConfig | `ProxyConfig` | Phase 2 | 已迁移 |
| ArticleRead / ArticleStar | `Article.isRead` 字段 | 新定位阶段 1 / 待确认 | `isRead` 已迁移；收藏（Star）未实现 |
| CustomQuery | `CustomQuery` | 新定位阶段 2 | 已迁移（2A/2E，含 key 与公开 RSS 路由） |
| Hook | `Hook` | 新定位阶段 2 | 已迁移（2A/2C，type + config JSON） |
| WebhookLog | `HookLog` | 新定位阶段 2 | 已迁移（2A/2B，更名并新增 retryCount） |
| Resource | `Resource` | 新定位阶段 2 | 已迁移（2A/2D） |
| DailyCount | `DailyCount` | 新定位阶段 2A / 3A | 实体/迁移（2A）与统计写入/重算/管理 API（3A）已完成 |
| `feed_hooks` | `feed_hooks` | 新定位阶段 2 | 已迁移（2A，显式表名） |
| `feed_custom_queries` | `feed_custom_queries` | 新定位阶段 2 | 已迁移（2A，显式表名） |
| `category_custom_queries` | `category_custom_queries` | 新定位阶段 2 | 已迁移（2A，显式表名） |
| `webhook_log_articles` | `hook_log_articles` | 新定位阶段 2 | 已迁移（2A，显式表名） |

## 6. 页面路由映射

> 说明：旧 UI 路由 301 重定向已在阶段 3C 实现（`server/middleware/legacy-routes.ts`）；下表“阶段”列为旧编号对照，实际状态以 `docs/plan/todo.md` 与新定位阶段规划为准。

| 旧版路由 | 新版路由 | 现状/规划 |
|----------|----------|------|
| `/login` `/register` `/personal` | `/login` `/register` `/personal` | 已迁移（Phase 1 API + 阶段 1 页面）；同路由无需重定向（3C 新增 `/feed` 等旧路径 301 重定向，保留 locale/查询串） |
| `/feed` `/category` `/article` | `/feeds` `/categories` `/articles` | 已迁移（阶段 1）；3C 完成旧路由 301 重定向（保留 locale/查询串） |
| `/hook` `/webhook-log` | `/hooks` `/hook-logs` | 已迁移（阶段 2）；3C 完成旧路由 301 重定向 |
| `/custom-query` | `/custom-queries` | 已迁移（阶段 2）；3C 完成旧路由 301 重定向与旧 id+key URL 兼容 |
| `/proxy-config` `/resource` | `/proxy-configs` `/resources` | 已迁移（阶段 1/2）；3C 完成旧路由 301 重定向 |
| `/admin/*` | `/admin/*` | 已迁移（阶段 3A：`/admin/users`、`/admin/system`、`/admin/daily-count`）；3C 完成旧路由 301 重定向（含 `/admin/user`→`/admin/users`、保留 locale 前缀与查询串） |
| `/` `/about` `/404` | `/` `/about`、Nuxt 默认 404（`/docs` 为 VitePress 文档站） | 已迁移/部分（`/`、`/about` 阶段 1 完成） |

## 7. 第三方服务依赖

| 服务 | 旧版用途 | 新版现状/规划 |
|------|----------|--------------|
| push-all-in-one | 推送通知渠道 | 已迁移（阶段 2B/2C） |
| OpenAI 兼容接口 | AI 总结 / 分类生成 | 已迁移（阶段 2C） |
| qBittorrent WebAPI | BitTorrent 自动下载 | 已迁移（阶段 2D） |
| Auth0 / OIDC Provider | 第三方一键登录 | 已迁移（阶段 3B，可选环境变量开关；本地 mock provider 验证，真实凭据待部署联调） |
| Redis | 缓存 | 未排期（当前仅 CustomQuery 单实例内存缓存；多实例共享待裁定） |

## 8. 风险与兼容性

1. **Hook 配置兼容**：旧版 6 类 Hook 的 `config` JSON 结构需在新版保持可解析，避免用户配置丢失。
2. **自定义查询语法**：旧版自定义查询的查询条件 DSL 需在新版文档化并保持兼容。
3. **数据库迁移**：旧版 SQLite/MySQL/PostgreSQL → 新版已迁移库的离线只读迁移 CLI 已在 3C 实现（`pnpm run migrate:legacy`，详见 [使用说明](../usage.md) 与 [数据库设计文档](../design/database.md#_10-旧版数据迁移)）；主键按阶段 3 草案 §7 推荐默认 A 保留旧数值 ID 字符串（真实生产旧库迁移仍需人工确认并在备份副本执行）。
4. **OIDC 兼容**：第三方登录涉及 OIDC 流程，参考旧版 `docs/oidc-compatibility.md` 的兼容性经验。
5. **OPML 兼容**：导出格式需对齐 OPML 1.0/2.0，多级分类嵌套结构保持一致。

## 9. 相关文档

- [路线图](./roadmap.md)：阶段划分与里程碑
- [当前待办](./todo.md)：当前迭代任务
- [积压待办](./backlog.md)：未进入当前迭代的待办池
- [待办归档](./todo-archive.md)：历史归档
- [数据库设计](../design/database.md)：新版数据模型
- [认证设计](../design/authentication.md)：新版认证架构
