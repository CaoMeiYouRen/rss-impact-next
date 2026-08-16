# RSS Impact Next 迁移方案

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

> 状态说明：`已迁移` / `进行中` / `规划中`（对应 [路线图](./roadmap.md) 阶段）。

| 旧版功能 | 目标阶段 | 状态 | 备注 |
|----------|----------|------|------|
| 工程基础设施（多环境配置、统一响应、错误处理） | Phase 1 | 已迁移 | `server/utils/config.ts`、`api-response.ts`、`error-handler.ts` |
| 数据库多引擎（SQLite/MySQL/Postgres） | Phase 1 | 已迁移 | TypeORM + `CustomColumn` 兼容层 |
| 用户认证（注册/登录/会话） | Phase 1 | 已迁移 | Better-Auth，`/api/auth/*` |
| UI 基础框架（PrimeVue、布局、暗黑模式） | Phase 1 | 已迁移 | `layouts/default.vue` 等 |
| 后台任务骨架（Nitro Tasks + 日志） | Phase 1 | 已迁移 | `server/tasks/ping.ts` |
| 用户/会话/账户数据模型 | Phase 1 | 已迁移 | `server/entities/*` |
| 分类 / 订阅源 / 文章数据模型 | Phase 2 | 已迁移 | `server/entities/{category,feed,article,proxy-config}.entity.ts`，含采集状态字段与索引 |
| 订阅源 / 分类 / 文章 API（CRUD、手动刷新、已读） | Phase 2 | 已迁移 | `server/api/{feeds,categories,articles}/`，统一响应 + zod 校验 + 用户隔离 |
| 代理配置 API（HTTP/HTTPS/SOCKS 类型） | Phase 2 | 已迁移 | `server/api/proxy-configs/`，协议白名单校验 |
| RSS 拉取与解析（rss-parser、去重、GUID 唯一） | Phase 2 | 已迁移 | `lib/rss/` 解析/去重（GUID URL 优先 + 内容哈希兜底） |
| 自动抓取全文（无需配置 CSS 查询器） | Phase 2 | 已迁移 | `lib/rss/fulltext.ts`（jsdom 提取 + DOMPurify XSS 过滤） |
| 抓取 cron 频率配置（5 分钟 ~ 每天） | Phase 2 | 已迁移 | `lib/rss/constants.ts` 对齐旧版 `RssCron`，`server/services/feed-scheduler.service.ts` |
| 抓取代理支持 | Phase 2 | 已迁移 | `lib/rss/fetcher.ts`（http CONNECT 隧道 + socks SocksClient） |
| 阅读体验（列表视图、批量已读、收藏） | Phase 3 | 规划中 | |
| OPML 1.0/2.0 导入导出（含多级分类） | Phase 3 | 规划中 | |
| 自定义查询 → RSS/Atom/JSON 输出 | Phase 3 | 规划中 | 旧版核心差异化能力 |
| Hook 规则引擎（触发条件 + 排除规则） | Phase 4 | 规划中 | 标题包含、作者匹配、分类筛选 |
| Webhook Hook（全部 HTTP 方法） | Phase 4 | 规划中 | |
| Notification Hook（push-all-in-one） | Phase 4 | 规划中 | 对齐旧版推送渠道 |
| 正则替换 Hook | Phase 4 | 规划中 | 旧版 `regular` |
| 反转触发（RSS 源出错时触发） | Phase 4 | 规划中 | 旧版 `reverseTriggerHooks` |
| Hook 执行日志与重试（指数退避） | Phase 4 | 规划中 | |
| 下载 Hook（md5/后缀过滤） | Phase 5 | 规划中 | |
| BitTorrent Hook（qBittorrent、体积过滤） | Phase 5 | 规划中 | |
| AI Hook（总结、总结后推送、分类生成/翻译） | Phase 5 | 规划中 | |
| 资源管理（下载文件管理） | Phase 5 | 规划中 | |
| 日统计（Daily Count） | Phase 5 | 规划中 | |
| 系统管理（OS 信息、用户管理） | Phase 5 | 规划中 | |
| Auth0 / OIDC 第三方登录 | Phase 5 | 规划中 | 旧版 Auth0 + 草梅 Auth |
| Redis 缓存 | Phase 5 | 规划中 | 旧版 CacheService |
| Docker 部署与 CI/CD 质量门禁 | Phase 6 | 规划中 | |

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
| ArticleRead / ArticleStar | `Article.isRead` 字段 | Phase 3 | 规划中，简化为字段 |
| CustomQuery | `CustomQuery` | Phase 3 | 规划中 |
| Hook | `Hook` | Phase 4 | 规划中，type + config JSON |
| WebhookLog | `HookLog` | Phase 4 | 规划中，更名并新增 retryCount |
| Resource | `Resource` | Phase 5 | 规划中 |
| DailyCount | `DailyCount` | Phase 5 | 规划中 |
| `feed_hooks` | `feed_hooks` | Phase 4 | 连接表，建议显式指定 `@JoinTable({ name })` 保持与旧版一致 |
| `feed_custom_queries` | `feed_custom_queries` | Phase 3 | 连接表 |
| `category_custom_queries` | `category_custom_queries` | Phase 3 | 连接表 |
| `webhook_log_articles` | `hook_log_articles` | Phase 4 | 连接表 |

## 6. 页面路由映射

| 旧版路由 | 新版路由（规划） | 阶段 |
|----------|------------------|------|
| `/login` `/register` `/personal` | `/login` `/register` `/personal` | Phase 2 | 认证 API 已迁移（Phase 1），页面待实现 |
| `/feed` `/category` `/article` | `/feeds` `/categories` `/articles` | Phase 2~3 |
| `/hook` `/webhook-log` | `/hooks` `/hook-logs` | Phase 4 |
| `/custom-query` | `/custom-queries` | Phase 3 |
| `/proxy-config` `/resource` | `/proxy-configs` `/resources` | Phase 2 / Phase 5 |
| `/admin/*` | `/admin/*` | Phase 5 |
| `/` `/docs` `/about` `/404` | `/` `/docs` `/about` `/404` | Phase 0/3 |

## 7. 第三方服务依赖

| 服务 | 旧版用途 | 新版规划 |
|------|----------|----------|
| push-all-in-one | 推送通知渠道 | Phase 4 复用 |
| OpenAI 兼容接口 | AI 总结 / 分类生成 | Phase 5 复用 |
| qBittorrent WebAPI | BitTorrent 自动下载 | Phase 5 复用 |
| Auth0 / OIDC Provider | 第三方一键登录 | Phase 5 迁移 |
| Redis | 缓存 | Phase 5 迁移 |

## 8. 风险与兼容性

1. **Hook 配置兼容**：旧版 6 类 Hook 的 `config` JSON 结构需在新版保持可解析，避免用户配置丢失。
2. **自定义查询语法**：旧版自定义查询的查询条件 DSL 需在新版文档化并保持兼容。
3. **数据库迁移**：从旧版 SQLite/MySQL 数据迁移到新版时，主键策略（自增 → 雪花 ID）需提供转换脚本，详见 [数据库设计文档](../design/database.md#10-旧版数据迁移)。
4. **OIDC 兼容**：第三方登录涉及 OIDC 流程，参考旧版 `docs/oidc-compatibility.md` 的兼容性经验。
5. **OPML 兼容**：导出格式需对齐 OPML 1.0/2.0，多级分类嵌套结构保持一致。

## 9. 相关文档

- [路线图](./roadmap.md)：阶段划分与里程碑
- [当前待办](./todo.md)：当前迭代任务
- [积压待办](./backlog.md)：未进入当前迭代的待办池
- [待办归档](./todo-archive.md)：历史归档
- [数据库设计](../design/database.md)：新版数据模型
- [认证设计](../design/authentication.md)：新版认证架构
