# RSS Impact Next 当前待办

> 说明：本文件仅保留当前迭代（下一阶段）任务。已完成阶段请迁移到 `todo-archive.md`。
> 本阶段对应 [迁移方案](./migration.md) 的 Phase 2 功能矩阵条目。

## 当前迭代：Phase 2 RSS 核心引擎 (RSS Core & Harvesting)

> 已完成子项：数据模型与数据库（迭代 1）已归档至 [待办归档](./todo-archive.md)。

### 1) RSS 采集与解析 (Harvesting & Parsing)

- [x] **RSS 拉取与解析** (Priority: High)
  - [x] 集成 `rss-parser`，实现支持 HTTP 代理的 RSS/Atom 拉取（对齐旧版 `proxy-config` 复用）。
  - [x] 实现基于 GUID 的防重复入库与内容哈希兜底。
  - [x] 对齐旧版 `isFetchFullText`：集成 `jsdom` + `DOMPurify` 自动抓取全文并做 XSS 过滤。
  - [x] **验收标准**: 通过测试夹具验证解析、去重、全文抓取三条主链路。

- [x] **抓取调度任务 (rss-fetch)** (Priority: High)
  - [x] 基于 Nitro Tasks 实现 `rss-fetch` 周期任务，支持按订阅源 cron 频率配置（对齐旧版 `RssCron`）。
  - [x] 集成 `p-queue` 控制并发抓取，指数退避重试失败订阅源。
  - [x] 抓取失败时记录错误状态到 `Feed.last_error_*`，成功时更新 `last_fetched_at`。
  - [x] **验收标准**: 后台任务日志输出抓取统计（成功/失败/新增文章数），失败订阅源自动重试。

> 迭代 2 已完成：`lib/rss/` 纯逻辑层（解析/去重/全文/代理）、`server/services/feed-fetch.service.ts` 采集主链路、
> `server/services/feed-scheduler.service.ts` 调度（cron 到期 + p-queue）、`server/tasks/rss-fetch.ts`（每 5 分钟轮询）。
> 审计登记的风险项见下方迭代 3 待办。

### 2) API 与页面 (API & Pages)

- [ ] **Feed / Category / Article API** (Priority: High)
  - [ ] 实现订阅源 CRUD（含手动刷新）、分类 CRUD、文章查询/删除/标记已读接口。
  - [ ] 实现 ProxyConfig CRUD API，支持 HTTP/HTTPS/SOCKS 类型与用户隔离。
  - [ ] 全部接口遵循统一响应结构与 `zod` 校验。
  - [ ] **验收标准**: API 单测覆盖 CRUD 主链路，非法参数返回 400，代理配置 API 通过测试。
  - [ ] **风险项（审计 RG-W01）**: 非全文链路 `content:encoded` 未经 XSS 过滤直接入库，渲染前必须决定入口/出口清洗边界（防止 `v-html` 存储型 XSS）。
  - [ ] **风险项（审计 RG-W02）**: GUID 去重为 check-then-insert、无 DB 唯一约束，调度 tick 重叠或手动刷新并发时可重复入库；评估 `(userId, guid)` 复合唯一索引或 per-feed in-flight 锁。

- [ ] **基础页面** (Priority: Medium)
  - [ ] 实现订阅管理、分类管理、文章列表页面（基于 PrimeVue）。
  - [ ] **验收标准**: 页面在暗黑模式下无样式异常，移动端布局正常。

## 本迭代完成定义 (DoD)

- [x] `docs/plan/migration.md` 中 Phase 2 对应条目状态同步为"进行中/已迁移"（功能迁移矩阵与数据模型映射表已同步）。
- [ ] 核心能力具备最小可演示流程（接口 + 测试 + 文档）。