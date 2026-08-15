# RSS Impact Next 积压待办 (Backlog)

> 本文件承接未进入当前迭代的待办，是积压待办池。来源包括：
>
> - [路线图](./roadmap.md) 中尚未排期的阶段规划条目；
> - [迁移方案](./migration.md) 中状态为"规划中"的迁移条目；
> - 迭代过程中被延期的具体事项（对齐 [AI 协作规范](../standards/ai-collaboration.md) 的"默认延期的范围"）。
>
> 条目状态以来源文件为准；由 `@product-manager` 评估后，按优先级进入 [当前待办](./todo.md)。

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
