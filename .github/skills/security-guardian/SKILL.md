---
name: security-guardian
description: 安全守卫技能，识别输入注入、越权、敏感信息泄露与高危配置。
version: 1.0.0
author: GitHub Copilot
appliesTo: "server/**/*.ts"
---

# Security Guardian Skill

## 能力

- 审查认证授权流程。
- 审查输入校验和输出脱敏。
- 审查日志与配置中的敏感信息风险。

## 指令

1. 任何外部输入必须验证。
2. 禁止在代码中硬编码密钥。
3. 对高风险改动给出明确阻断建议。
4. 参考 `docs/standards/security.md` 执行检查。
