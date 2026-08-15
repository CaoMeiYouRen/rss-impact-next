# RSS Impact Next 当前待办

> 说明：本文件仅保留当前迭代任务。已完成阶段请迁移到 `todo-archive.md`。

## 当前迭代：Phase 2 RSS 核心引擎

### 1) 数据模型与数据库 (Data Model & Schema)

- [ ] **Category / Feed / Article 实体** (Priority: High)
  - [ ] 编写 `Category`、`Feed`、`Article` TypeORM 实体，对齐 [迁移方案](./migration.md) 数据模型映射。
  - [ ] 为 `Article` 建立 GUID 唯一索引与 `feed_id + published_at` 复合索引。
  - [ ] 编写初始迁移文件并验证 SQLite/Postgres 双引擎可执行。
  - [ ] **验收标准**: `pnpm typeorm migration:generate` 与 `pnpm typeorm migration:run` 成功，实体 CRUD 通过测试。

- [ ] **代理配置实体 (ProxyConfig)** (Priority: Medium)
  - [ ] 编写 `ProxyConfig` 实体，支持 HTTP/HTTPS/SOCKS 类型与用户隔离。
  - [ ] **验收标准**: 代理配置 CRUD API 通过测试。

### 2) RSS 采集与解析 (Harvesting & Parsing)

- [ ] **RSS 拉取与解析** (Priority: High)
  - [ ] 集成 `rss-parser`，实现支持 HTTP 代理的 RSS/Atom 拉取。
  - [ ] 实现基于 GUID 的防重复入库与内容哈希兜底。
  - [ ] 对齐旧版 `isFetchFullText`：集成 `jsdom` + `DOMPurify` 自动抓取全文并做 XSS 过滤。
  - [ ] **验收标准**: 通过测试夹具验证解析、去重、全文抓取三条主链路。

- [ ] **抓取调度任务 (rss-fetch)** (Priority: High)
  - [ ] 基于 Nitro Tasks 实现 `rss-fetch` 周期任务，支持按订阅源 cron 频率配置（对齐旧版 `RssCron`）。
  - [ ] 集成 `p-queue` 控制并发抓取，指数退避重试失败订阅源。
  - [ ] **验收标准**: 后台任务日志输出抓取统计（成功/失败/新增文章数）。

### 3) API 与页面 (API & Pages)

- [ ] **Feed / Category / Article API** (Priority: High)
  - [ ] 实现订阅源 CRUD（含手动刷新）、分类 CRUD、文章查询/删除/标记已读接口。
  - [ ] 全部接口遵循统一响应结构与 `zod` 校验。
  - [ ] **验收标准**: API 单测覆盖 CRUD 主链路，非法参数返回 400。

- [ ] **基础页面** (Priority: Medium)
  - [ ] 实现订阅管理、分类管理、文章列表页面（基于 PrimeVue）。
  - [ ] **验收标准**: 页面在暗黑模式下无样式异常，移动端布局正常。

## 本迭代完成定义 (DoD)

- [ ] `docs/plan/migration.md` 中 Phase 2 对应条目状态同步为“已迁移”。
- [ ] 核心能力具备最小可演示流程（接口 + 测试 + 文档）。
