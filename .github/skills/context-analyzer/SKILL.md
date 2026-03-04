---
name: context-analyzer
description: 快速抽取任务上下文、影响范围与约束条件。
version: 1.0.0
author: GitHub Copilot
appliesTo: "**/*"
---

# Context Analyzer Skill

## 能力

- 识别用户目标、当前阶段与约束。
- 识别受影响目录、文件和依赖边界。
- 输出执行前的风险点与假设清单。

## 指令

1. 先读取 `docs/plan/todo.md` 与相关规范。
2. 标记高风险改动（安全、数据库、认证、路由）。
3. 只输出与当前任务相关的上下文，避免噪音。
