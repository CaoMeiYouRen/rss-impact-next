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

- [ ] 明确数据库与 ORM 方案（SQLite/MySQL/Postgres 兼容策略）。
- [ ] 建立统一 API 响应与错误处理中间层。
- [ ] 建立鉴权/会话基础设施（兼容第三方登录扩展）。
- [ ] 建立服务层与共享工具层目录结构。

### Phase 2：RSS 核心能力迁移

- [ ] 分类管理（Category CRUD）。
- [ ] 订阅管理（Feed CRUD + URL 校验）。
- [ ] RSS 拉取与解析流程（含失败重试与日志）。
- [ ] OPML 导入/导出。

### Phase 3：文章与阅读能力

- [ ] 文章入库去重与状态管理（已读/收藏等）。
- [ ] 文章查询（分页、过滤、搜索）。
- [ ] 文章阅读页与正文清洗。

### Phase 4：Hook 引擎迁移（核心）

- [ ] Hook 数据模型与规则匹配引擎。
- [ ] 推送通知 Hook（基于 `push-all-in-one`）。
- [ ] Webhook Hook（支持主流 HTTP 方法）。
- [ ] 反转触发模式（源异常触发）。
- [ ] 执行日志与可观测性。

### Phase 5：高级能力迁移

- [ ] 下载 Hook（md5 / 后缀过滤）。
- [ ] BitTorrent Hook（含体积过滤与 `mediaContent` 支持）。
- [ ] AI Hook（总结/翻译/分类生成）。
- [ ] 正则替换与高级过滤。
- [ ] 自定义查询转 RSS。
- [ ] 代理配置与资源管理。

### Phase 6：发布与运维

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
