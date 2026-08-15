# RSS Impact Next 待办归档

## 2026-03 Phase 0（已归档）

- [x] 初始化 Nuxt 项目与 TypeScript。
- [x] 接入 ESLint、Vitest、Husky、Commitizen。
- [x] 提供最小页面与示例 API（`/api/test`）。
- [x] 提供服务端 API 基础测试样例。

> 归档说明：Phase 0 为项目启动阶段，目标为“可运行 + 可测试 + 可协作”。

## 2026-08 Phase 1（已归档）

- [x] 环境与配置：多环境环境变量校验（`zod` + `consola`）。
- [x] 数据库层：TypeORM 多数据库适配（SQLite 开发 / PostgreSQL 生产 / MySQL 生产）。
- [x] 统一响应：API 标准化 Result 包装器与全局错误处理。
- [x] 认证系统：Better-Auth 集成，提供基础 Email/Password 鉴权。
- [x] UI 与组件：PrimeVue 4 + Aura 主题，基础布局与暗黑模式。
- [x] 后台任务骨架：Nitro Tasks + 结构化日志（`server/tasks/ping.ts`）。
- [x] 用户 / 会话 / 账户实体（`server/entities/*`）。
- [x] 工程结构优化（参考 momei）：数据库层集中 `server/database/`、库代码 `lib/`、路由分层 `server/routes/`、测试就近放置、`@/` 路径别名统一。

> 归档说明：Phase 1 为工程基础设施阶段，目标为"可运行 + 可认证 + 可调度"。详细迁移对照见 [迁移方案](./migration.md)。
