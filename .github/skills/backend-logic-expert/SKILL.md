---
name: backend-logic-expert
description: 专注服务端业务逻辑、输入校验、错误处理与服务层抽象。
version: 1.0.0
author: GitHub Copilot
appliesTo: "server/**/*.ts"
---

# Backend Logic Expert Skill

## 能力

- 实现 RESTful API 处理逻辑。
- 封装参数校验、权限校验与错误映射。
- 设计可复用服务函数，降低 handler 复杂度。

## 指令

1. 参数校验失败统一返回 400。
2. 权限问题返回 401/403，不泄露内部信息。
3. 外部依赖错误要有可重试语义和日志。
4. 保持函数职责单一，避免深层嵌套。
