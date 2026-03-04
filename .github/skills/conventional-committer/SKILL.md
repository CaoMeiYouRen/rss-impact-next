---
name: conventional-committer
description: 生成符合 Conventional Commits 的提交信息与提交拆分建议。
version: 1.0.0
author: GitHub Copilot
appliesTo: "**/*"
---

# Conventional Committer Skill

## 能力

- 根据改动类型生成提交标题。
- 给出原子化提交拆分建议。
- 确保消息语义与实际改动一致。

## 指令

1. 优先使用 `feat/fix/docs/refactor/test/chore`。
2. 提交标题应简短清晰，使用中文或用户语言。
3. 禁止将无关改动混入同一提交。
