---
name: nuxt-code-editor
description: 按 Nuxt 4 + TypeScript 规范生成和修改前后端代码。
version: 1.0.0
author: GitHub Copilot
appliesTo: "**/*.{ts,vue,scss,md}"
---

# Nuxt Code Editor Skill

## 能力

- 生成 `<script setup lang="ts">` 组件。
- 编写 `server/api` Nitro Handler。
- 保持增量修改，避免无关重写。

## 指令

1. 遵循 `docs/standards/development.md`。
2. API 返回遵循 `docs/standards/api.md`。
3. 优先将复杂逻辑下沉到 `server/services` 或 `utils/shared`。
4. 新增逻辑必须具备可测试性。
