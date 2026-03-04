# Copilot Instructions for rss-impact-next

## Scope

这些指令适用于本仓库所有代码与文档改动。

## Core Rules

1. 先读规范再写代码：优先参考 `docs/standards/*.md`。
2. 先对齐规划再实现：参考 `docs/plan/roadmap.md` 与 `docs/plan/todo.md`。
3. 修改应最小化：只改当前任务相关文件，避免无关重构。
4. API 必须标准化：遵循 `ApiResponse` 结构与统一错误语义。
5. 新增逻辑应可测试：优先补齐 Vitest 测试。

## Architecture Hints

- 页面：`pages/`
- 服务端 API：`server/api/`
- 测试：`tests/`
- 文档：`docs/`

建议逐步补齐：`server/services/`、`utils/shared/`。

## Preferred Stack

- Nuxt 4 + TypeScript
- Vitest
- PrimeVue 4（规划中）
- Better-Auth（规划中）
- Drizzle ORM（todo 基线）

## Pre-Commit Checklist

在提交前建议执行：

1. `pnpm lint`
2. `pnpm typecheck`
3. `pnpm test`
