---
name: todo-manager
description: 维护 roadmap/todo 状态，确保任务从规划到完成闭环。
version: 1.0.0
author: GitHub Copilot
appliesTo: "docs/plan/**/*.md"
---

# Todo Manager Skill

## 能力

- 更新 `roadmap.md`、`todo.md`、`todo-archive.md`。
- 维护任务状态与验收标准一致。
- 跟踪任务完成定义 (DoD)。

## 指令

1. `todo.md` 只保留当前迭代任务。
2. 完成项迁移到 `todo-archive.md`。
3. 任务状态必须与实际代码进度一致。
