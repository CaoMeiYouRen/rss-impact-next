# RSS Impact Next 路线图

## 1. 项目愿景

`rss-impact-next` 是 RSS Impact 的下一代全栈重构版本，目标是在 Nuxt 全栈架构下，逐步迁移并增强旧版 `rss-impact-web` + `rss-impact-server` 的核心能力：

- RSS 订阅管理
- Hook 自动化引擎（通知 / Webhook / 下载 / BitTorrent / AI）
- 多用户与权限体系
- 可部署、可扩展、可测试的工程基础

## 2. 当前状态（2026-03）

- 已完成：项目初始化、Nuxt 基础页面、示例 API、基础测试链路。
- 进行中：文档与规范体系建设。
- 未开始：业务模块迁移与核心功能实现。

## 3. 阶段规划

### Phase 0：基础骨架（已完成）

- [x] 初始化 Nuxt 项目与 TypeScript。
- [x] 配置 ESLint、Vitest、Husky、Commitizen。
- [x] 建立最小可运行页面与示例 API。

### Phase 1：工程基础设施（进行中）

- [ ] 环境与配置：实现多环境环境变量校验 (`zod` + `consola`)。
- [ ] 数据库层：引入 TypeORM，配置多数据库适配（SQLite 开发/PostgreSQL 生产/MySql 生产）。
- [ ] 统一响应：建立 API 标准化 Result 包装器与全局错误处理。
- [ ] 认证系统：集成 Better-Auth，提供基础 Email/Password 与扩展鉴权能力。
- [ ] UI 与组件：整合 PrimeVue 4，建立基础布局与交互标准。

### Phase 2：RSS 核心引擎 (RSS Core & Harvesting)

- [ ] 数据模型：建立 `Category` (分类), `Feed` (订阅源), `Article` (文章) 模型。
- [ ] 采集系统：实现支持 HTTP 代理的 RSS 拉取与 `rss-parser` 健壮解析。
- [ ] 智能去重：设计基于内容哈希或 GUID 的防重复入库机制。
- [ ] 内容清理：集成 `DOMPurify` / `jsdom` 进行正文提取与 XSS 过滤。
- [ ] 任务调度：利用 Nitro Tasks 实现高可靠的后台抓取轮询。

### Phase 3：阅读与管理交互 (Reader Experience)

- [ ] 界面交互：瀑布流/无限滚动文章列表，支持多种视图（卡片/列表）。
- [ ] 增强阅读：沉浸式阅读模式，支持正文重排与 Markdown 渲染。
- [ ] 快捷操作：批量标为已读、收藏状态同步、J/K 快捷键支持。
- [ ] 导入导出：完美兼容 OPML 1.0/2.0 标准与多级分类保持。

### Phase 4：自动化 Hook 引擎 (Automation & Webhooks)

- [ ] 规则引擎：支持逻辑组合触发条件（如：标题包含、作者匹配、分类筛选）。
- [ ] 动作系统：
    -   Webhook: 支持自定义 Payload 模板与 Header。
    -   Notification: 集成常用推送渠道（钉钉、飞书、Telegram）。
    -   Persistence: 文章自动归档与附件下载。
-   [ ] 可观测性：Hook 执行生命周期追踪、重试机制（Exponential Backoff）与详细日志。

### Phase 5：高级扩展与 AI (Advanced & AI Integration)

- [ ] AI 增强：利用集成 AI 模型进行文章摘要、情感分析与自动标签。
- [ ] 下载引擎：支持 MD5 过滤、后缀筛选与 BitTorrent 种子触发转发。
- [ ] 资源中转：实现网页资源（图片/附件）的本地化缓存或代理访问。
- [ ] 多租户：完善用户隔离机制与 API Key 管理。

### Phase 6：发布与交付 (Release & Delivery)

- [ ] Docker 与 `docker-compose` 完整验证。
- [ ] CI/CD 质量门禁（Lint/Typecheck/Test）。
- [ ] 文档站与使用手册完善。
- [ ] 首个公开可用版本发布。

## 4. 里程碑定义

- **M1**：完成 Phase 1，形成稳定开发骨架。
- **M2**：完成 Phase 2~3，具备基础 RSS 可用能力。
- **M3**：完成 Phase 4，恢复项目核心竞争力（Hook 自动化）。
- **M4**：完成 Phase 5~6，达到生产可部署标准。

## 5. 风险与依赖

- 旧版能力迁移范围广，需分阶段确保可回归。
- 第三方服务（AI、Webhook、BitTorrent）稳定性与安全性需要专门治理。
- 数据模型演进需兼顾 SQLite 与 MySQL/Postgres 的兼容策略。
