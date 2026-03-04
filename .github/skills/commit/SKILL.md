---
name: commit
description: 仅在本地创建规范提交，不推送远端。
version: 1.0.0
author: GitHub Copilot
appliesTo: "**/*"
---

# Commit（本地提交）技能

## 目标

- 在当前仓库创建可追溯、原子化的本地提交。
- 严格遵守分支安全与提交规范，不执行推送。

## 强制规则

1. 禁止在默认分支（`main/master`）直接提交。
2. 禁止执行任何 `push` 操作。
3. 用户可见文本统一使用中文。
4. 提交信息遵循 Conventional Commits，与改动语义一致。
5. 单次提交仅包含一个功能点，不混入无关改动。

## 流程

### 1) 预检

1. `git branch --show-current` 获取当前分支；若为空（detached HEAD）则终止。
2. 识别远端默认分支并记为 `{default_branch}`。
3. 若当前为 `{default_branch}`，先创建新分支再提交：
   - 命名优先遵循项目约定；若无约定，使用 `feat/<topic>`、`fix/<topic>`、`docs/<topic>`。

### 2) 暂存与提交

1. 运行 `git status --porcelain`：
   - 无改动：直接告知用户“无可提交内容”并结束。
   - 已暂存且无未暂存：直接进入提交。
   - 同时有暂存与未暂存：询问用户“仅提交已暂存（partial）”或“全部暂存后提交（full）”。
   - 仅未暂存：默认 `git add -A`。
2. 读取 `git diff --cached` 生成提交信息：
   - 类型优先：`feat` / `fix` / `docs` / `refactor` / `test` / `chore`。
   - 标题简洁、单一意图，避免 `wip`、`update` 等模糊词。
3. 执行 `git commit`。

### 3) 输出

- 输出格式：`已提交 {short_hash}：{commit_message}`。
- 若用户选择 `partial`，需补充提示“仍有未暂存改动未纳入本次提交”。

## 建议验证

默认仅执行与改动相关的定向测试；以下场景建议执行全量 `pnpm test`：

1. 改动涉及核心业务逻辑且影响范围较大（跨模块、认证权限、数据模型、关键流程）。
2. 准备合并到 `master` 前的最终回归。

常规验证建议：

1. `pnpm lint`
2. `pnpm typecheck`
3. 运行受影响测试文件（如 `pnpm test -- tests/server/api/test.test.ts`）
