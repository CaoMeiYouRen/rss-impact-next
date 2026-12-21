# UI 框架设计文档

> **2026-12-21 S1.4 状态**：阶段 1 UI 重构与 PrimeVue 清理的实现与全量验证完成（独立 Review Gate 记录见 `artifacts/review-gate/2026-12-21-s1.2-s1.4-phase1-closeout.md`）；全站统一使用 `caomei-ui@1.9.0` + `@lucide/vue`。规范与验证要求见 [UI 规范](../standards/ui.md) 与 [测试规范](../standards/testing.md)。

## 1. 概述

RSS Impact Next 采用 Nuxt 4 + Vue 3.5 + TypeScript，UI 层由 `caomei-ui@1.9.0` 提供组件、主题 token 与内建 i18n 文案，图标统一使用 `@lucide/vue`。不再保留 PrimeVue 依赖、插件、`pi pi-*` 图标或旧主题变量。

## 2. 技术栈与接入

- **组件库**：`caomei-ui` 1.9.0（精确锁定），通过 `caomei-ui/nuxt` 模块自动导入 `Caomei*` 组件与 composable；`prefix: 'Caomei'`、`darkMode: 'class'`、`injectStyles: true`。
- **主题**：品牌主色 `#10b981`，浅色 `primary-foreground: #0b0b0d`（7.75:1），暗色 `#34d399 / #0b0b0d`（10.23:1）；`assets/css/main.css` 仅保留 brand token 覆盖与基础重置/skip-link/无障碍工具类。
- **图标**：`@lucide/vue` 直接依赖；纯图标按钮使用 `CaomeiButton icon-only` + `label`，不再使用 `pi pi-*`。
- **Provider**：`app.vue` 根部依次为 `CaomeiToastProvider` → `CaomeiConfirmDialog` → `CaomeiTooltipProvider` → `CaomeiConfigProvider`（locale 由 `useCaomeiLocale()` 绑定 i18n）。
- **布局**：`layouts/default.vue` 为响应式应用壳（桌面侧边栏 + 移动 `CaomeiDrawer` + skip link + 语义 landmark）；`layouts/auth.vue` 为登录/注册布局。
- **i18n**：`@nuxtjs/i18n@10.7.0`，`zh-CN` 默认根路径 + `en-US` `/en-US`（`prefix_except_default`，cookie `ri_locale`）；词条位于 `i18n/locales/{zh-CN,en-US}/{common,app,nav,auth,errors,feeds,features}.json`，key parity 由 `pnpm run check:i18n` 校验。
- **主题三态**：`useAppTheme()` 提供 `light/dark/system`（cookie `ri-theme` + localStorage + 旧 `theme` 迁移），`app.vue` 首帧内联脚本防 FOUC，`plugins/theme.client.ts` 监听系统偏好。
- **认证**：Better-Auth + `useAuth()` SSR 会话共享、`isAdmin` 精确角色判定；`middleware/auth.global.ts` 保护非公开页面并带 locale 感知的 `redirect`；登录后回跳经 `resolveSafeRedirect` 校验，拒绝跨站/反斜杠/控制字符。

## 3. 页面与组件约定

- 业务页面：`/feeds`（快速添加预览、桌面 DataTable + 移动卡片、表单抽屉、OPML 导入导出）、`/categories`、`/articles`（筛选/批量已读/详情 Dialog `maximizable`）、`/` 工作台、`/proxy-configs`、`/personal`、`/about` 以及认证页。
- 弹层与反馈：`CaomeiDrawer`/`CaomeiDialog` 使用 `v-model:open`；删除等危险操作使用 `useConfirm().confirm` Promise；轻提示使用 `useToast().show/success/danger`。
- 表单：`CaomeiForm`/`CaomeiFormItem` 绑定错误与 `aria-*`；`CaomeiSelect` 的“全部/未分类”使用 `''` 哨兵 + `allowEmptyValue`，提交前映射回 `null`。
- 响应式与 a11y：390/768/1440 无横向溢出；每页唯一 `h1`、skip link、语义地标、图标按钮可访问名、表单 label/错误关联、移动端触控目标 ≥44px。

## 4. 验证与门禁

- 质量门：`pnpm run lint`、`pnpm run typecheck`、`pnpm run test`、`pnpm run build`、`pnpm run check`（残留 + i18n parity）、`pnpm run test:e2e`、`pnpm run test:a11y`、`pnpm run lint:md`/`docs:build`。
- 浏览器验证：Playwright 1.66.0 + axe 4.14.1，1440×900 / 768×1024 / 390×844 三项目，覆盖登录/注册/应用壳/业务页/主题/语言/a11y；证据保存于 `artifacts/ui-validation/`（gitignored）。
- 代码质量与审查：按 `docs/standards/ui.md`、`testing.md` 与 `AGENTS.md` 执行，改动收尾须经独立 `code-quality-auditor` Review Gate Pass。
