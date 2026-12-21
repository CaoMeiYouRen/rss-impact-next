# AI 代理配置文档 (AGENTS.md)

## 1. 概述

本文档定义 `rss-impact-next` 项目中的 AI 代理体系、技能矩阵与协作边界。目标是让 AI 在保证安全、质量与可维护性的前提下，高效推进 Nuxt 全栈开发。

## 2. 项目基本信息

- **项目名称**: RSS Impact Next
- **核心框架**: Nuxt 4.x (Vue 3.x + TypeScript)
- **运行时**: Nitro (Server/API)
- **包管理器**: PNPM
- **质量约束**: ESLint + Stylelint + Vitest + Playwright/axe + `pnpm run check`（UI 残留/i18n parity）+ Conventional Commits
- **当前阶段**: 新定位承接 · 阶段 1 已完成（S1.0–S1.4：caomei-ui 基座、应用壳/认证/i18n/a11y、业务页重做、PrimeVue 清理与残留检查；独立 Review Gate Pass，记录见 `artifacts/review-gate/2026-12-21-s1.2-s1.4-phase1-closeout.md`）；阶段 2 待启动，见 `docs/plan/todo.md`

## 3. 核心协作准则

### 3.1 规范优先

AI 在修改任何代码前，必须先读取并遵循（入口见 [项目规范索引](./docs/standards/index.md)）：

- `docs/standards/ai-collaboration.md`（PDTFC+ 工作流、搜索优先、验证矩阵）
- `docs/standards/development.md`
- `docs/standards/api.md`
- `docs/standards/ui.md`（caomei-ui 接入、PrimeVue 共存白名单与 UI 验证口径）
- `docs/standards/testing.md`
- `docs/standards/security.md`
- `docs/standards/planning.md`
- `docs/standards/git.md`

### 3.2 规划闭环

- 开发前：对齐 `docs/plan/roadmap.md` 与 `docs/plan/todo.md`。
- 开发后：同步更新文档状态与验收结果。
- 禁止“代码完成但规划未同步”。

### 3.3 PDTFC+ 工作流

采用 `PDTFC+` 循环（完整定义见 [AI 协作规范](./docs/standards/ai-collaboration.md)）：

1. **P (Plan)**: 拆解需求、定义验收标准。
2. **D (Do)**: 实现代码（前后端/服务层）。
3. **A (Audit)**: 代码审计（强制 Review Gate，未放行不得进入后续阶段）。
4. **V (Validate)**: UI 浏览器验证（无 UI 影响时显式说明跳过）。
5. **T (Test)**: 补齐并运行相关测试。
6. **F (Finish)**: 文档收口与单次提交。
7. **+ (Docs/Audit)**: 安全与文档闭环复核。

### 3.4 Session 感知

- 新 session 开局按 [full-stack-master agent](./.github/agents/full-stack-master.agent.md) 的 Session 协议恢复上下文（`.session/current-task.yaml`、`.session/runtime-state.json`、`.session/wisdom.md`、`docs/plan/todo.md`）。
- session 收尾更新 `.session/` 文件并输出收尾摘要。
- wisdom 蒸馏机制见 [Session Wisdom 蒸馏机制](./docs/design/governance/session-wisdom-distillation.md)。

## 4. 智能体矩阵 (AI Agents Matrix)

- **核心编排**: `@full-stack-master`
- **规划管理**: `@product-manager`
- **业务开发**: `@frontend-developer`、`@backend-developer`
- **质量安全**: `@code-auditor`、`@test-engineer`、`@ui-validator`
- **文档与问答**: `@documentation-specialist`、`@qa-assistant`

对应定义位于：

- `.github/agents/*.agent.md`（主定义）
- `.github/skills/**/SKILL.md`（主定义）
- `.claude/`、`.opencode/`、`.agents/` 为平台镜像（由 `scripts/setup/setup-ai.mjs` 维护链接）

## 5. 安全红线

1. 除非用户明确指定，**不得修改或删除** `.env`、`AGENTS.md`。
2. 严禁硬编码任何密钥、令牌、数据库密码等敏感信息。
3. 终端命令执行前必须确认当前目录与命令影响范围。
4. 进行架构级/路线图级重大变更前，必须先向用户确认。

## 6. 语言与沟通要求

1. 默认使用用户语言回复（本项目默认中文）。
2. 输出应简洁、可执行、可追溯。
3. 明确说明假设、风险和下一步建议。

## 7. 相关文档

- 规划: `docs/plan/roadmap.md`、`docs/plan/todo.md`、`docs/plan/todo-archive.md`
- 规范: [项目规范索引](./docs/standards/index.md)
- 指南: [AI 协同开发指南](./docs/guide/ai-development.md)
- 使用: `docs/usage.md`
