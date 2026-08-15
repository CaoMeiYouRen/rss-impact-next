# Copilot Instructions for rss-impact-next

## Scope

这些指令仅用于本仓库中编写代码时的上下文。

## Core Rules

1. 先读规范再写代码：优先参考 `docs/standards/*.md`（入口见 [docs/standards/index.md](../docs/standards/index.md)）。
2. 先对规划再实现：参考 `docs/plan/roadmap.md` 与 `docs/plan/todo.md`。
3. 修改应最小化，只改当前任务相关的文件，不做无关重构。
4. API 响应需标准化，遵循 `ApiResponse` 结构与统一错误处理。
5. 业务逻辑应可测试，优先编写 Vitest 测试。

## Architecture Hints

- 页面：`pages/`
- 服务端 API：`server/api/`
- 测试：`tests/`
- 文档：`docs/`
- 服务层：`server/services/`、`utils/shared/`

## Preferred Stack

- Nuxt 4 + TypeScript
- Vitest
- PrimeVue 4
- Better-Auth
- TypeORM

## Pre-Commit Checklist

提交前请执行：

1. `pnpm lint`
2. `pnpm typecheck`
3. `pnpm test`
