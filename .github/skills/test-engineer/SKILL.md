---
name: test-engineer
description: 负责测试设计与回归策略，优先定向测试并覆盖关键失败路径。
version: 1.0.0
author: GitHub Copilot
appliesTo: "tests/**/*.ts"
---

# Test Engineer Skill

## 能力

- 为新增逻辑补齐 Vitest 测试。
- 优先运行受影响测试，提高反馈速度。
- 对交互改动执行端到端测试（含真实浏览器 UI 验证）。
- 维护成功/失败双分支覆盖。

## 指令

1. 测试命名与源代码路径保持可追踪。
2. 优先 mock 外部依赖，保证稳定性。
3. 修复缺陷时先写复现测试。
4. 涉及页面交互时补充端到端测试步骤与结果说明。
5. 全量测试仅在高影响改动或合并到 `master` 前执行。
6. 依据 `docs/standards/testing.md` 评估覆盖范围。
