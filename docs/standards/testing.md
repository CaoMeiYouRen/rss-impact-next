# RSS Impact Next 测试规范

## 1. 测试目标

保证核心业务（RSS 拉取、Hook 触发、API 行为）在迭代过程中稳定可回归。

## 2. 测试栈

- **测试框架**：Vitest（`tests/unit/**` 与就近 `*.test.ts`；排除 `tests/e2e/**`）
- **Nuxt 测试工具**：`@nuxt/test-utils`
- **E2E / a11y**：`@playwright/test` + `@axe-core/playwright`（`tests/e2e/**`；视口/axe 阈值要求见 [UI 规范](./ui.md) §5）
- **当前测试形态**：API/服务端集成测试 + 单元测试 + Playwright E2E/axe（见 `server/api/*.test.ts`、`tests/unit/**`、`tests/e2e/**`）；UI 真实浏览器验证口径见 §8 与 [UI 规范](./ui.md)

## 3. 目录与命名规范

### 3.1 测试目录

测试按层级区分放置：

- **单元测试就近放置**：与源码文件同目录，命名 `*.test.ts`（如 `server/api/test.test.ts`、`components/feed-card.test.ts`）；跨模块纯逻辑测试放 `tests/unit/**`。
- **服务端接口与流程测试**：与对应 API 文件同目录（`server/api/**/*.test.ts`）。
- **集成测试**：`tests/integration/**`。
- **E2E 测试**：`tests/e2e/**`（`.spec.ts`，由 Playwright 运行，Vitest 不收集）。
- **通用 mock**：`tests/mocks/**`。

### 3.2 命名规则

- 单元/服务端测试统一使用 `*.test.ts`；E2E 测试统一使用 `*.spec.ts`。
- 文件名应直接对应被测功能，如 `feed.test.ts`、`hook-engine.test.ts`、`auth-shell.spec.ts`。
- 就近放置的测试文件名与被测文件同名（如 `posts/index.get.ts` 对应 `posts/index.get.test.ts`）。

## 4. 覆盖策略

### 4.1 必测范围

1. API 成功路径与错误路径。
2. 参数校验失败分支。
3. Hook 规则匹配与执行结果。
4. 关键数据处理（去重、过滤、状态更新）。

### 4.2 覆盖率建议

- 全项目：≥ 60%
- 核心服务（RSS 解析、Hook 引擎、API 服务层）：≥ 80%

## 5. 测试编写实践

- 外部依赖必须 mock（网络请求、第三方通知、下载、AI 服务）。
- 禁止测试中直接调用真实生产服务。
- 测试应使用确定性数据，避免依赖当前时间或外部状态。

## 6. 运行策略

### 6.1 日常开发

优先执行与改动相关的定向测试，避免每次全量运行造成效率下降。

### 6.2 全量回归触发条件

以下场景必须执行全量测试：

- 影响多个核心模块的重构。
- 认证授权、权限、数据模型变更。
- Hook 执行引擎核心逻辑调整。

### 6.3 常用命令

```bash
# 运行测试
npm run test

# 覆盖率
npm run test:coverage

# 运行指定测试（就近放置示例）
npm run test -- server/api/test.test.ts

# E2E 与 a11y（Playwright + axe；webServer 自动构建并启动生产服务）
pnpm run test:e2e
pnpm run test:a11y
```

## 7. 提交前质量要求

提交前至少完成：

1. `npm run lint`
2. `npm run typecheck`
3. 运行受影响测试文件（如 `pnpm test -- server/api/test.test.ts`）

默认仅执行与改动相关的定向测试；以下场景建议执行全量 `pnpm test`：

1. 改动涉及核心业务逻辑且影响范围较大（跨模块、认证权限、数据模型、关键流程）。
2. 准备合并到 `master` 前的最终回归。

## 8. UI / 真实浏览器验证（S1.0 起，S1.1 完善）

- 验证范围、视口/主题/a11y 阈值、证据存储与基线纪律统一见 [UI 规范](./ui.md) §4–§5，不在本文重复。
- **S1.1–S1.4 已落地**：E2E/视觉/a11y 用例在 `tests/e2e/**`（`.spec.ts`），覆盖认证/应用壳、feeds、categories/articles/proxy/personal、主题与语言、axe 业务页扫描；`webServer` 自动构建并指向独立测试库 `test/.tmp/e2e.db`，用例幂等初始化；命令为 `pnpm run test:e2e`、`pnpm run test:a11y`。`pnpm run check` 额外执行 UI 残留与 i18n key parity 检查。

