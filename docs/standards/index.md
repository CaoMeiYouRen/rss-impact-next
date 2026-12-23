# 项目规范 (Project Standards)

> 本文件为 rss-impact-next 项目级规范的索引入口。各专项规范的详细内容以独立文件形式存放于本目录。

## 规范复用策略

本项目的 AI 协作规范、开发规范、文档规范、测试规范参考 [momei](https://github.com/CaoMeiYouRen/momei) 项目的成熟体系完成独立化，并在此基础上按本项目自身实践演进，形成自有规范。

以下为本项目已自主维护的规范文档：

## 规范索引

| 规范 | 文件 | 说明 |
|------|------|------|
| AI 协作规范 | [ai-collaboration.md](ai-collaboration.md) | PDTFC+ 工作流、搜索优先原则、验证矩阵 |
| AI 资产治理 | [ai-governance.md](ai-governance.md) | Skills / Agents 分层、命名、生命周期 |
| 开发规范 | [development.md](development.md) | 命名规范、目录约束、模块分层 |
| 文档规范 | [documentation.md](documentation.md) | 文档层级、标题规范、Mermaid 图表 |
| UI 规范 | [ui.md](ui.md) | caomei-ui 1.9.0 接入、PrimeVue 共存白名单、组件/主题/响应式/无障碍与浏览器验证 |
| 测试规范 | [testing.md](testing.md) | Vitest + Playwright、测试分级、覆盖率目标、UI 验证要求 |
| 安全规范 | [security.md](security.md) | 安全红线、密钥管理、输入校验、AI 输出安全 |
| 项目规划 | [planning.md](planning.md) | 路线图维护、里程碑定义、任务分解、归档流程 |
| Git 规范 | [git.md](git.md) | 分支策略、提交规范、Review 前置 |
| API 规范 | [api.md](api.md) | REST API 设计、错误码、分页规范 |
| 性能规范 | [performance.md](performance.md) | Lighthouse 基线、资源预算（平台阶段适用） |
| 外部 Skills | [external-skills-intake.md](external-skills-intake.md) | 外部 skill 准入清单与失效处理 |

## 开发指南

| 指南 | 文件 | 说明 |
|------|------|------|
| AI 协同开发 | [../guide/ai-development.md](../guide/ai-development.md) | Agent-First 开发流程与 PDTFC+ 实践 |

## 项目级特殊约定

以下约定为 rss-impact-next 项目特有：

### 技术栈与工程基础

- Nuxt 4 + Nitro 全栈（Vue 3 + TypeScript），包管理器：PNPM；Node.js `^22.23.4 || ^24.22.1 || >=26.12.1`（与 `package.json` 的 `engines.node` 一致；CI 使用 Node 24，Docker 基座 `node:24.22.2-alpine3.23`）
- UI 组件库：`caomei-ui` 1.9.0（新页面唯一组件库；旧 PrimeVue 页面按 S1.0–S1.3 白名单过渡共存，S1.4 移除）；i18n `zh-CN`（默认）+ `en-US`（`@nuxtjs/i18n`，`prefix_except_default`）
- 质量约束：ESLint + Stylelint + Vitest + Playwright/axe + Conventional Commits

### 开发工作流

- 采用 PDTFC+ 循环：P (Plan) / D (Do) / A (Audit) / V (Validate) / T (Test) / F (Finish) / + (Docs/Audit)，完整定义见 [AI 协作规范](./ai-collaboration.md)

### 安全红线

1. 除非用户明确指定，不得修改或删除 `.env`、`AGENTS.md`
2. 严禁硬编码任何密钥、令牌、数据库密码等敏感信息
3. 终端命令执行前必须确认当前目录与命令影响范围
4. 进行架构级/路线图级重大变更前，必须先向用户确认

### 质量门

参见 [AGENTS.md](../../AGENTS.md)：

- `lint`、`typecheck` 是代码变更的基线检查
- `build` 和 `test` 按改动影响按需执行
- 所有改动在最终交付前须经过项目内 [code-quality-auditor](../../.github/skills/code-quality-auditor/SKILL.md) 审查
