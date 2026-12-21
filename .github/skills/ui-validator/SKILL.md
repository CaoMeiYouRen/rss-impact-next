---
name: ui-validator
description: 负责所有 UI 变更后的浏览器自动化验证，确保实际渲染效果符合预期。
metadata:
    internal: true
---

# UI Validator Skill (UI 验证专家技能)

## 概述 (Overview)

本技能专注于所有涉及 UI（用户界面）改动的闭环验证。它通过驱动真实的浏览器环境，确保代码层面的修改在不同主题模式、屏幕尺寸及交互状态下均能正确呈现。

## 核心职责 (Core Responsibilities)

### 1. 开发环境自检 (Dev Server Pre-check)
S1.1 起优先使用 Playwright，配置与验证要求分别见 [测试规范](../../../docs/standards/testing.md) §8 与 [UI 规范](../../../docs/standards/ui.md) §4–§5；`webServer` 自动管理构建与独立测试库，无需手工启动开发服务器。
使用 Chrome MCP / Chrome DevTools 补充交互排查时：
- **端口检查**：POSIX 用 `lsof -i:3100`（或 `ss -tlnp | grep :3100`），Windows 用 `Test-NetConnection -ComputerName 127.0.0.1 -Port 3100`；确需 dev server 时按 `package.json` 脚本启动。
- **避免重复**：若端口已占用，严禁再次启动服务器。

### 2. 浏览器自动化验证 (Browser Automation)
优先通过 Playwright + axe 做可回归验证，具体项目矩阵、用例与阈值以 `docs/standards/ui.md` §4–§5 和 `tests/e2e/**` 为准：
- **E2E/视觉**：覆盖登录/注册/应用壳/主题/语言切换/响应式/移动抽屉与截图证据（`artifacts/ui-validation/<date>/`，gitignored）。
- **无障碍**：按 UI 规范 axe 门禁执行，例外须登记。
- **补充检查**（Chrome MCP / DevTools）：导航受影响路由，切换主题与语言，读取 `getComputedStyle` 的 `--caomei-*`/桥接变量，获取 a11y 树快照与截图。

### 3. 改动对比与修复 (Comparison & Remediation)
- **视觉对比**：确认改动是否修复了原本存在的问题，或者新功能是否美观、符合 BEM 规范及样式变量。
- **回归修复**：若在浏览器中观察到样式冲突、覆盖不生效或对比度不足，必须回退至代码编辑阶段进行针对性修复。

## 指令 (Instructions)

1. **先确认服务，后访问**：Playwright 自动管理服务；手工浏览器检查前先确认端口/服务状态，不要假设服务器永远运行着。
2. **多模式检查**：所有 UI 修改须分别在 `light` / `dark`（含 system 跟随）与 zh-CN / en-US 下检查，并覆盖受影响视口。
3. **关键数据导向**：比起模糊的“看起来不错”，优先提供 `getComputedStyle` 的具体颜色值、几何尺寸、axe 结果或截图作为证据。
4. **证据闭环**：在任务总结中，应包含 UI 实际表现描述、命令/测试结果、截图路径与未覆盖边界。

## 使用示例 (Usage Example)

输入: "修改了应用壳与主题切换。"
动作:
1. 按测试规范 §8 运行 E2E 与 a11y 检查。
2. 按 UI 规范 §4–§5 用 `evaluate_script` / Playwright 断言检查 --caomei-* 与桥接变量、三态主题 cookie、首帧 class、移动抽屉 ESC/焦点归还、`<html lang>` 与无横向溢出。
3. 保留截图到 `artifacts/ui-validation/<date>/` 并反馈未覆盖边界。
