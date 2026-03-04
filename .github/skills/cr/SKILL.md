---
name: cr
description: 本地改动与 PR 的代码审查技能，支持诊断与交互式修复选择。
version: 1.0.0
author: GitHub Copilot
appliesTo: "**/*"
---

# CR（代码审查）技能

## 目标

- 对本地改动或 PR 改动进行结构化审查。
- 仅输出“已确认问题”，避免噪音与误报。
- 审查结论与 `docs/standards/*.md` 保持一致。

## 路由规则

按顺序匹配第一条命中规则：

1. `$ARGUMENTS` 为 `diagnosis` → `references/diagnosis.md`
2. `$ARGUMENTS` 为 PR 编号或包含 `/pull/` 的 URL → `references/pr-review.md`
3. 其它情况 → `references/local-review.md`

命中后仅遵循对应文件，不再并行执行其它流程。

## 通用约束

1. 用户可见文本统一使用中文。
2. 审查时必须优先读取并遵循：
   - `docs/standards/development.md`
   - `docs/standards/api.md`
   - `docs/standards/security.md`
   - `docs/standards/testing.md`
   - `docs/standards/documentation.md`
3. 输出问题前必须二次复核，确认是“真实问题”而非风格偏好。
4. 修复阶段遵循最小改动原则，不做无关重构。
