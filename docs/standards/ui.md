# RSS Impact Next UI 与组件库规范

> 适用阶段：2026-12-21 起（阶段 1 S1.0–S1.4 已完成（独立 Review Gate Pass，记录见 `artifacts/review-gate/2026-12-21-s1.2-s1.4-phase1-closeout.md`）：接入 `caomei-ui@1.9.0` + 根 Provider/应用壳/认证/三态主题/i18n/a11y 基线，重做全部业务页，移除 PrimeVue）。组件 API、主题 token 与迁移差异以上游文档为唯一事实源，本文只保留项目级接入约定与验证要求。

## 1. 技术栈与版本

- **新页面唯一组件库**：`caomei-ui`（当前精确锁定 `1.9.0`），通过 `caomei-ui/nuxt` 模块自动导入 `Caomei*` 组件与 composable。
- **运行环境**：Node.js `^22.23.4 || ^24.22.1 || >=26.12.1`（与 `package.json` 的 `engines.node` 一致，对齐 `push-all-in-one@4.8.0`；当前 CI 使用 Node 24，Docker 基座 `node:24.22.2-alpine3.23`；锁定的 `better-sqlite3@12.11.1` 已声明支持 Node 26）。
- **图标**：`@lucide/vue` 为直接依赖；使用 `CaomeiButton` 的 `#icon` 插槽或 `CaomeiIcon`，纯图标按钮必须提供 `label`/`aria-label`，不引入 `primeicons`。
- **样式**：SCSS/BEM 或项目 CSS + `--caomei-*` 语义 token；不引入 Tailwind / UnoCSS；不写 `@layer` 覆盖 caomei-ui 同名声明；主题覆盖优先写在 `html:root` / `html:root.dark` 或与预设同元素。
- **上游参考**：上游 `caomei-ui` 仓库的 `CHANGELOG.md`、`docs/release-notes/1.9.0-upgrade.md`、`docs/guide/primevue-migration.md`、`docs/components/**`、`docs/design/theming.md`；升级前必须阅读目标版本 `BREAKING CHANGES` 与升级指南。

## 2. PrimeVue 已移除（S1.4 收口）

- 阶段 1 已删除 `plugins/primevue.ts`、移除 `primevue` / `@primevue/*` 依赖、移除布局内 `<Toast/>`/`<ConfirmDialog/>` 与旧桥接变量；所有页面/布局/组件均仅用 `caomei-ui` 与 `@lucide/vue`。
- 残留与词条一致性由 `pnpm run check`（`scripts/quality/check-ui-residue.mjs` + `check-i18n-parity.mjs`）守门并接入 CI；后续禁止重新引入第二套 UI 库或 `pi pi-*`/`p-*` 类。

## 3. 组件接线约定（1.9.0）

- **Select / MultiSelect / AutoComplete**：不渲染 `null`/`undefined` 选项值；“全部/未分类”使用 `''` 哨兵 + `allowEmptyValue`，在 API 边界映射回 `null`；`required` 与 `CaomeiFormItem` 插槽 `required`/`aria-required` 绑定，`allowEmptyValue` 下提交前校验；表单全宽用 `--caomei-select-max-width`（1.9.0 已移除 MultiSelect 根宽限制）。
- **DataTable**：使用 `data` + `columns` + `#cell-{key}`（无 `<Column>`/`size`）；`lazy` 必填 `rowKey` 与 `totalRecords`，`page` 为 1 基；服务端排序传 `manualSorting`；受控 `selection` 在 `update:selection` 回写；移动端 ≤768px 使用卡片列表。
- **Dialog / Drawer**：`v-model:open`、`title`；宽度用 `size` / `breakpoints` / `--caomei-dialog-width`，不写 inline `:style="{width}"`；1.9.0 支持 `maximizable`；1.8.0 起自动浮层堆栈，应用级常驻浮层使用 `--caomei-z-global: 2000`。
- **Toast / Confirm**：根部放置 `CaomeiToastProvider` / `CaomeiConfirmDialog` 一次；后代用 `useToast().show` / `useConfirm().confirm`（`Promise<boolean>`）；不在根层外调用，否则运行时报错。
- **FormItem / 表单**：使用 `--caomei-form-item-message-gap` 等 token，不写负 margin 补偿；错误与 label 关联需可访问。
- **i18n**：`@nuxtjs/i18n`（`zh-CN` 默认根路径 + `en-US` `/en-US` 前缀，`prefix_except_default`；cookie `ri_locale`；`i18n/config/locale-registry.ts` 为语言与词条文件唯一来源）；`app.vue` 以 `useCaomeiLocale()` 同步 `CaomeiConfigProvider :locale`；`plugins/caomei-locale.ts` 预留非预注册语言静态注册；新增/重做页面与壳层文案禁止硬编码，词条放 `i18n/locales/{zh-CN,en-US}/{common,app,nav,auth,errors,feeds,features}.json` 并保持 key parity。
- **主题 / 暗色**：`caomeiUI.darkMode: 'class'`；旧的 `--primary-color` 等桥接变量已随 PrimeVue 移除（S1.4），统一使用 `--caomei-*`；`useAppTheme()` 提供 light/dark/system 三态（cookie `ri-theme` + localStorage 兜底），`app.vue` 的 `useHead` 内联首帧脚本在 hydration 前设置 `<html>` 状态，`plugins/theme.client.ts` 绑定系统偏好监听；浅/深色都须验证对比度与 token。

## 4. 响应式、暗色与无障碍

- **视口**：390（移动）/ 768（平板）/ 1440（桌面）三档；无横向溢出；主要触控目标 ≥44px；表格在 ≤768px 转卡片/抽屉。
- **暗色**：light / dark / system 三态；切换与刷新不得出现 FOUC；`html.dark` 与 `--caomei-*` 主题一致。
- **a11y**：WCAG 2.1 AA 基线；每页唯一 `h1`、语义地标、skip link、键盘可达、焦点可见、Dialog/Drawer 焦点陷阱与归还、图标按钮可访问名、表单 label 与错误关联、状态不只靠颜色。

## 5. 验证与 Review 要求

- **Playwright + axe（S1.1 起）**：`tests/e2e/**` 使用 `@playwright/test` 1.66.0（Chromium，项目视口 1440/768/390）与 `@axe-core/playwright` 4.14.1；axe 不得存在 serious/critical 违规（确需例外须在用例中登记原因与替代检查）；执行命令与测试放置位置见 [测试规范](./testing.md) §8。
- **真实浏览器验证**：任何 UI 改动须启动应用并用真实浏览器检查（Playwright；必要时 Chrome DevTools / OpenChamber browser 补充交互排查）：页面无 console/page error；读取 `getComputedStyle` 验证 `--caomei-*` 与桥接变量；覆盖浅/深、zh-CN/en-US 与受影响视口；保存截图/证据到 `artifacts/ui-validation/<date>/`（gitignored）。
- **不得以“构建通过”替代 UI 验收**；受环境限制无法执行时必须在报告中写明未覆盖边界与定向复跑计划。
- **Review Gate**：UI/配置/文档改动同样须经独立 `code-quality-auditor` 审查 Pass，不得自审替代；Review 记录存 `artifacts/review-gate/`（gitignored）。
