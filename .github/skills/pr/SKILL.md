---
name: pr
description: 提交并推送本地改动，创建新 PR 或追加到已有 PR（遵循本项目规范）。
version: 1.0.0
author: GitHub Copilot
appliesTo: "**/*"
---

# PR 技能

## 目标

- 将当前任务改动以最小、可追溯的方式提交到远端。
- 在不破坏主分支安全的前提下，创建或更新 PR。

## 强制规则

1. 禁止直接向 `main/master` 推送提交。
2. 禁止 `git push --force`。
3. 用户可见说明统一使用中文。
4. 提交信息必须遵循约定式提交规范（Conventional Commits，如 `feat:`、`fix:`、`docs:`、`refactor:`、`test:`、`chore:`）。
5. 提交前默认执行 `pnpm lint`、`pnpm typecheck` 与定向测试；仅在“核心业务高影响改动”或“合并到 `master` 前”执行全量 `pnpm test`。

## 流程

### 1) 预检

1. `git branch --show-current` 获取当前分支；若为空（detached HEAD）则终止并提示先切换分支。
2. 检测默认分支并记为 `{default_branch}`。
3. 查询当前分支是否已有开启中的 PR：
   - `gh pr list --head {branch} --state open --json number,url`

模式判定：

- 当前分支是 `{default_branch}`：进入“创建模式”。
- 当前分支不是 `{default_branch}` 且已有开启 PR：进入“追加模式”。
- 当前分支不是 `{default_branch}` 且无开启 PR：进入“创建模式”。

### 2) 暂存与提交信息

1. 运行 `git status --porcelain`：
   - 无输出：本地无未提交改动，跳转到“推送与 PR”。
   - 同时存在 staged 与 unstaged：询问用户是“仅提交已暂存”还是“全部暂存后提交”。
   - 仅 unstaged：默认 `git add -A`。
2. 读取 `git diff --cached`，基于“用户可感知变更”生成提交信息：
   - 优先遵循仓库约定（Conventional Commits）。
   - 标题应简洁、单一意图，避免含糊词（如 `update`、`wip`）。

### 3) 推送与 PR

#### 追加模式

- 若有暂存改动，先提交。
- 推送当前分支并输出已有 PR 链接。
- 若既无可提交改动，也无待推送提交，则告知用户无需操作。

#### 创建模式

1. 若当前在 `{default_branch}`，先创建新分支：
   - 命名优先遵循项目约定；若无明确约定，使用 `feat/<topic>`、`fix/<topic>`、`docs/<topic>` 之一。
2. 若有暂存改动，先提交。
3. 推送并创建 PR：
   - 标题：简明描述“本次改动的核心价值”。
   - 描述：使用中文，至少包含三段：`变更内容`、`验证方式`、`风险与回滚`。
4. 输出 PR URL。

## 输出要求

- 明确说明：提交哈希、提交信息、目标分支、PR 链接。
- 若存在未纳入本次提交的本地改动，必须显式提示。
