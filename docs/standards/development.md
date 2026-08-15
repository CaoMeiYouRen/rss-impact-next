# RSS Impact Next 开发规范

## 1. 核心原则

- **全栈一致性**：基于 Nuxt 4 + Nitro，前后端代码在一个仓库内协同演进。
- **类型安全优先**：强制使用 TypeScript，严禁 `any`，优先 `unknown + 类型守卫`。
- **最小变更原则**：变更聚焦当前目标，避免无关重构。
- **复用优先**：优先复用已有工具函数和通用逻辑，减少重复实现。
- **可测试性优先**：新增业务逻辑应可被单元/集成测试覆盖。

## 2. 代码与命名规范

### 2.1 命名

- 文件名统一使用 `kebab-case`（如 `feed-item-card.vue`、`parse-rss.ts`）。
- 组件名、类型名使用 `PascalCase`。
- 变量、函数使用 `camelCase`，函数名应表达动作（如 `fetchFeedItems`）。

### 2.2 导入路径规范

- **路径别名**：统一使用 `@/` 作为项目根目录别名（如 `@/lib/auth`、`@/server/database`），替代过深的相对路径（`../../` 层级）。
- **同目录导入**：同目录文件使用相对路径 `./`（如 `./errors`、`./base-entity`）。
- **禁止跨目录相对路径**：跨目录引用一律使用 `@/` 别名，避免 `../../` 层级过深难以维护。

### 2.3 逻辑结构

- 优先使用 Early Return 降低嵌套深度。
- 单函数应保持单一职责，复杂逻辑拆分为可测试的小函数。
- 跨层调用需明确边界，避免页面直接耦合底层实现细节。

### 2.4 Vue / Nuxt 约定

- 页面与组件统一使用 `<script setup lang="ts">`。
- SSR 场景优先 `useFetch` / `useAsyncData`；客户端交互可使用 `$fetch`。
- 路由跳转优先 `navigateTo`。

## 3. 目录规划与依赖约束

### 3.1 目录结构

当前仓库的目录结构（参考成熟项目 momei 的经验整理）：

- `pages/`：页面路由。
- `components/`：可复用 UI 组件（与 `*.vue` 同级的 `*.test.ts` 就近放置）。
- `composables/`：通用组合式逻辑。
- `lib/`：客户端与服务端共享的库代码（如 `auth-client.ts`、`auth.ts`）。
- `middleware/`：前端路由中间件（后续有多个中间件时，使用数字前缀排序，如 `0-auth.ts`、`1-log.ts`）。
- `utils/`：前后端可复用纯函数（`utils/shared/` 分层，避免直接依赖服务端）。
- `server/api/`：后端 API（`/api/*` 路由）。
- `server/routes/`：非 `/api` 开头的服务端路由（如 `robots.txt`、`feed.xml`、`.well-known/*`）。
- `server/database/`：数据库层集中目录（数据源、命名策略、类型适配）。
- `server/entities/`：TypeORM 实体（`*.entity.ts`）。
- `server/services/`：服务编排层（业务逻辑聚合，后续补齐）。
- `server/utils/`：服务端工具函数（日志、会话、外部调用封装）。
- `server/middleware/`：服务端中间件（后续有多个时使用数字前缀排序）。
- `server/plugins/`：Nitro 插件（任务调度、种子数据等，后续补齐）。
- `tests/`：集成测试与 E2E 测试（`tests/e2e/**`、`tests/integration/**`）、通用 mock（`tests/mocks/**`）。

### 3.2 测试放置原则

- **单元测试就近放置**：与源码文件同目录，命名 `*.test.ts`（如 `server/api/posts/index.get.test.ts`、`components/feed-card.test.ts`）。
- **集成测试与 E2E 测试**：放在 `tests/` 目录（`tests/e2e/**`、`tests/integration/**`）。
- **通用 mock**：放在 `tests/mocks/**`。

### 3.3 依赖方向约束

- `utils/shared` 不得依赖 `server/**` 或 `pages/**`。
- `server/**` 可依赖 `utils/shared`，反向依赖禁止。
- `pages/components/composables` 可依赖 `utils/shared`，不得直接依赖服务端私有实现。
- `lib/**` 中的服务端代码（如 `auth.ts`）可依赖 `server/**`，但客户端代码（如 `auth-client.ts`）不得依赖服务端实现。

## 4. 提交与分支规范

- 提交信息遵循 Conventional Commits。
- 推荐通过 `npm run commit`（Commitizen）生成规范提交。
- 每次提交应是单一功能点的原子变更。

常用类型：

- `feat`：新功能
- `fix`：问题修复
- `docs`：文档变更
- `refactor`：重构
- `test`：测试相关
- `chore`：工具链/配置调整

## 5. 开发命令与提交流程

### 5.1 常用命令

```bash
# 本地开发
npm run dev

# Lint
npm run lint

# 类型检查
npm run typecheck

# 测试
npm run test

# 测试覆盖率
npm run test:coverage

# 构建
npm run build
```

### 5.2 提交前质量门槛

在提交前必须确保以下命令通过：

1. `npm run lint`
2. `npm run typecheck`
3. `npm run test`

## 6. 与规划/文档联动

- 新需求先进入 `docs/plan/roadmap.md`。
- 纳入当前迭代后，再拆分到 `docs/plan/todo.md`。
- 功能完成后同步更新 `docs/usage.md` 与相关规范文档。
