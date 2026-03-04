# RSS Impact Next 当前待办

> 说明：本文件仅保留当前迭代任务。已完成阶段请迁移到 `todo-archive.md`。

## 当前迭代：Phase 1 工程基础设施

### 1) 工程基础设施与鉴权 (Engineering & Auth)

- [ ] **统一响应与验证** (Priority: High)
  - [ ] 实现 `ApiResponse` 包装器 (`{ code, message, data, timestamp }`)。
  - [ ] 集成 `zod` 并封装 `validateRequest` 实用工具。
  - [ ] **验收标准**: 所有 `server/api` 接口遵循统一结构，非法参数返回 400 且带字段级错误信息。

- [ ] **数据库与 Drizzle ORM** (Priority: High)
  - [ ] 编写 Drizzle Schema 基础草案 (`users`, `sessions`, `accounts`)。
  - [ ] 配置 `drizzle-kit` 支持 SQLite/Postgres 双引擎切换。
  - [ ] **验收标准**: 运行 `pnpm db:generate` 成功，本地 `sqlite` 数据库初始化完成。

- [ ] **Better-Auth 集成** (Priority: Medium)
  - [ ] 完成 `better-auth` 插件定义与服务器逻辑。
  - [ ] 实现 `/api/auth/register` 与 `/api/auth/login`。
  - [ ] **验收标准**: 前端可通过 `Better-Auth` 客户端成功登录，并持有持久化 Session。

- [ ] **UI 基础框架** (Priority: Medium)
  - [ ] 基于 PrimeVue 4 配置 `Aura` 主题与暗黑模式切换逻辑。
  - [ ] 建立 `layouts/default.vue` (带侧边栏与面包屑导航)。
  - [ ] **验收标准**: 页面在暗黑模式下无样式异常，布局响应式适配移动端。

### 2) 任务调度与 RSS 原型 (RSS Prototyping)

- [ ] **后台任务骨架**
  - [ ] 使用 Nitro Tasks 注册一个简单的 `ping` 定时任务。
  - [ ] 集成 `consola` 进行结构化日志记录。
  - [ ] **验收标准**: 后台控制台每分钟输出一次任务执行日志。

## 本迭代完成定义 (DoD)

- [ ] `docs/standards` 与 `docs/plan` 已同步更新。
- [ ] 核心基础能力具备最小可演示流程（接口 + 测试 + 文档）。

