---
name: code-quality-auditor
description: 执行代码质量门禁，按风险选择定向或全量测试策略。
version: 1.0.0
author: GitHub Copilot
appliesTo: "**/*"
---

# Code Quality Auditor Skill

## 能力

- 识别并阻断 lint/typecheck 基线失败。
- 标记超范围变更与不必要重构。
- 发现违反命名与目录边界的实现。

## 指令

1. 默认执行：`pnpm lint`、`pnpm typecheck` 与定向测试；仅在核心高影响改动或合并到 `master` 前执行全量 `pnpm test`。
2. 新增错误必须优先修复。
3. 对无关变更给出回滚建议。
