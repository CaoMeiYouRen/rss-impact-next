# AI 代理配置文档 (AGENTS.md)

## 1. 概述

本文档定义 `rss-impact-next` 项目中的 AI 代理体系、技能矩阵与协作边界。目标是让 AI 在保证安全、质量与可维护性的前提下，高效推进 Nuxt 全栈开发。

## 2. 项目基本信息

- **项目名称**: RSS Impact Next
- **核心框架**: Nuxt 4.x (Vue 3.x + TypeScript)
- **运行时**: Nitro (Server/API)
- **包管理器**: PNPM
- **质量约束**: ESLint + Stylelint + Vitest + Conventional Commits
- **当前阶段**: Phase 1 工程基础设施（见 `docs/plan/todo.md`）

## 3. 核心协作准则

### 3.1 规范优先

AI 在修改任何代码前，必须先读取并遵循：

- `docs/standards/development.md`
- `docs/standards/api.md`
- `docs/standards/testing.md`
- `docs/standards/security.md`
- `docs/standards/planning.md`

### 3.2 规划闭环

- 开发前：对齐 `docs/plan/roadmap.md` 与 `docs/plan/todo.md`。
- 开发后：同步更新文档状态与验收结果。
- 禁止“代码完成但规划未同步”。

### 3.3 PDTFC+ 工作流

采用 `PDTFC+` 循环：

1. **P (Plan)**: 拆解需求、定义验收标准。
2. **D (Do)**: 实现代码（前后端/服务层）。
3. **T (Test)**: 补齐并运行相关测试。
4. **F (Fix)**: 修复测试与审计问题。
5. **C (Commit)**: 规范提交并同步文档。
6. **+ (Docs/Audit)**: 安全与文档闭环复核。

## 4. 智能体矩阵 (AI Agents Matrix)

- **核心编排**: `@full-stack-master`
- **规划管理**: `@product-manager`
- **业务开发**: `@frontend-developer`、`@backend-developer`
- **质量安全**: `@code-auditor`、`@test-engineer`、`@ui-validator`
- **文档与问答**: `@documentation-specialist`、`@qa-assistant`

对应定义位于：

- `.github/agents/*.agent.md`
- `.github/skills/**/SKILL.md`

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
- 规范: `docs/standards/development.md`、`docs/standards/api.md`、`docs/standards/testing.md`、`docs/standards/security.md`、`docs/standards/planning.md`、`docs/standards/documentation.md`
- 使用: `docs/usage.md`
