# CLAUDE.md

本文件为 Claude Code 在本仓库工作时的行为指南。
除此之外也必须遵守 `AGENTS.md` 中的规则。

## 项目概览

`rss-impact-next` 是基于 Nuxt 4 的全栈 RSS + Hook 系统，目标是迁移并增强旧版 RSS Impact 的核心能力（订阅、阅读、Hook 自动化、可部署交付）。

## 常用命令

### 开发

- `pnpm dev` - 启动开发服务器
- `pnpm build` - 构建生产版本
- `pnpm preview` - 预览构建结果

### 质量

- `pnpm lint` - ESLint 检查
- `pnpm lint:css` - Stylelint 检查
- `pnpm typecheck` - Nuxt TypeScript 检查

### 测试

- `pnpm test` - 运行 Vitest
- `pnpm test:coverage` - 覆盖率报告

### 文档

- `pnpm docs:dev` - 文档开发模式
- `pnpm docs:build` - 构建文档
- `pnpm docs:preview` - 预览文档

## 强制阅读顺序

### 任务开始前

1. `AGENTS.md`
2. `docs/plan/roadmap.md`
3. `docs/plan/todo.md`
4. `docs/standards/planning.md`

### 开发前

1. `docs/standards/development.md`
2. `docs/standards/api.md`
3. `docs/standards/security.md`

### 测试前

1. `docs/standards/testing.md`

### 文档变更前

1. `docs/standards/documentation.md`

## AI 代理与技能

- 代理定义：`.github/agents/*.agent.md`
- 技能定义：`.github/skills/**/SKILL.md`
- Copilot 指令：`.github/copilot-instructions.md`

## 行为边界

1. 使用用户语言回复（默认中文）。
2. 不确定需求时先澄清，再执行。
3. 重大架构变更必须先确认。
4. 除非用户明确要求，不修改 `.env` 与 `AGENTS.md`。
