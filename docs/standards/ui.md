# RSS Impact Next UI 与组件库规范

> 适用阶段：2026-12-21 起（阶段 1 S1.0 接入 `caomei-ui@1.9.0`；PrimeVue 旧页面过渡共存至 S1.4）。组件 API、主题 token 与迁移差异以上游文档为唯一事实源，本文只保留项目级接入约定与验证要求。

## 1. 技术栈与版本

- **新页面唯一组件库**：`caomei-ui`（当前精确锁定 `1.9.0`），通过 `caomei-ui/nuxt` 模块自动导入 `Caomei*` 组件与 composable。
- **运行环境**：Node.js `>=22`（当前 CI/Docker 使用 Node 24；当前锁定的 `better-sqlite3@12.6.2` 未验证 Node 26，升级 Node 26 前须先升级原生依赖）。
- **图标**：`@lucide/vue` 为直接依赖；使用 `CaomeiButton` 的 `#icon` 插槽或 `CaomeiIcon`，纯图标按钮必须提供 `label`/`aria-label`，不引入 `primeicons`。
- **样式**：SCSS/BEM 或项目 CSS + `--caomei-*` 语义 token；不引入 Tailwind / UnoCSS；不写 `@layer` 覆盖 caomei-ui 同名声明；主题覆盖优先写在 `html:root` / `html:root.dark` 或与预设同元素。
- **上游参考**：上游 `caomei-ui` 仓库的 `CHANGELOG.md`、`docs/release-notes/1.9.0-upgrade.md`、`docs/guide/primevue-migration.md`、`docs/components/**`、`docs/design/theming.md`；升级前必须阅读目标版本 `BREAKING CHANGES` 与升级指南。

## 2. PrimeVue 共存白名单（S1.0–S1.3）

### 2.1 当前状态（S1.0，2026-12-21）

- **仍使用 PrimeVue 的文件**：`pages/index.vue`、`pages/feeds.vue`、`pages/categories.vue`、`pages/articles.vue`、`layouts/default.vue`（`<Toast/>`/`<ConfirmDialog/>`）、`components/layout/app-header.vue`、`components/layout/app-sidebar.vue`、`components/layout/theme-toggle.vue`、`plugins/primevue.ts`（以及 PrimeVue 依赖）。S1.0 仅接入 caomei-ui 基座，现有页面均未使用 `Caomei*` 组件。
- **不使用组件库**：`app.vue`（仅布局壳）、`pages/about.vue`（纯文本）。
- **过渡规则**：旧 PrimeVue 页面原样运行；新页面或重做页面不得混用两套组件库。`composables/use-theme.ts` 当前导出 `useAppTheme` 以避免与 caomei-ui 自动导入的 `useTheme` 冲突，S1.1 重写主题时统一。

### 2.2 目标状态（S1.1+，重做后）

- **仅用 caomei-ui（不得再引用 PrimeVue）**：`app.vue`、`layouts/*`、`components/layout/*`、`pages/login.vue`、`pages/register.vue`、`pages/index.vue` 以及后续新页面/重做页面；其中 `pages/login.vue`、`pages/register.vue` 在 S1.1 新建。
- **旧 PrimeVue 页面**：`pages/feeds.vue`、`pages/categories.vue`、`pages/articles.vue` 按 S1.2/S1.3 切片逐个重做，重做后不得再引用 PrimeVue；S1.1 重做应用壳时同步从 `layouts/default.vue` 与 `components/layout/*` 移除 PrimeVue。
- **临时兼容**：S1.1 起布局可暂时保留 PrimeVue 的 `<Toast/>`/`<ConfirmDialog/>` 供旧页面使用，待旧页面清零后移除；S1.1 重写主题时统一 `useAppTheme`/`useTheme`。
- **移除条件（S1.4）**：全仓检索 `primevue`、`@primevue`、`pi pi-`、PrimeVue 组件标签与旧全局 Provider 均为零；删除 `plugins/primevue.ts` 与 PrimeVue 依赖/锁文件条目；同步更新 `docs/design/ui-framework.md`。

## 3. 组件接线约定（1.9.0）

- **Select / MultiSelect / AutoComplete**：不渲染 `null`/`undefined` 选项值；“全部/未分类”使用 `''` 哨兵 + `allowEmptyValue`，在 API 边界映射回 `null`；`required` 与 `CaomeiFormItem` 插槽 `required`/`aria-required` 绑定，`allowEmptyValue` 下提交前校验；表单全宽用 `--caomei-select-max-width`（1.9.0 已移除 MultiSelect 根宽限制）。
- **DataTable**：使用 `data` + `columns` + `#cell-{key}`（无 `<Column>`/`size`）；`lazy` 必填 `rowKey` 与 `totalRecords`，`page` 为 1 基；服务端排序传 `manualSorting`；受控 `selection` 在 `update:selection` 回写；移动端 ≤768px 使用卡片列表。
- **Dialog / Drawer**：`v-model:open`、`title`；宽度用 `size` / `breakpoints` / `--caomei-dialog-width`，不写 inline `:style="{width}"`；1.9.0 支持 `maximizable`；1.8.0 起自动浮层堆栈，应用级常驻浮层使用 `--caomei-z-global: 2000`。
- **Toast / Confirm**：根部放置 `CaomeiToastProvider` / `CaomeiConfirmDialog` 一次；后代用 `useToast().show` / `useConfirm().confirm`（`Promise<boolean>`）；不在根层外调用，否则运行时报错。
- **FormItem / 表单**：使用 `--caomei-form-item-message-gap` 等 token，不写负 margin 补偿；错误与 label 关联需可访问。
- **i18n**：`CaomeiConfigProvider` + `plugins/caomei-locale.ts` 同步语言；`zh-CN`/`en-US` 预注册，其余语言按子路径注册；1.9.0 支持运行期注册响应，但仍建议在 Provider 首次渲染前完成；页面文案禁止硬编码。
- **主题 / 暗色**：`caomeiUI.darkMode: 'class'`；项目兼容变量（`--primary-color` 等）桥接至 `--caomei-*`；浅/深色都须验证对比度与 token。

## 4. 响应式、暗色与无障碍

- **视口**：390（移动）/ 768（平板）/ 1440（桌面）三档；无横向溢出；主要触控目标 ≥44px；表格在 ≤768px 转卡片/抽屉。
- **暗色**：light / dark / system 三态；切换与刷新不得出现 FOUC；`html.dark` 与 `--caomei-*` 主题一致。
- **a11y**：WCAG 2.1 AA 基线；每页唯一 `h1`、语义地标、skip link、键盘可达、焦点可见、Dialog/Drawer 焦点陷阱与归还、图标按钮可访问名、表单 label 与错误关联、状态不只靠颜色。

## 5. 验证与 Review 要求

- **真实浏览器验证**：任何 UI 改动须启动应用并用真实浏览器检查（Chrome DevTools / OpenChamber browser；S1.1 起补 Playwright + axe）：页面无 console/page error；读取 `getComputedStyle` 验证 `--caomei-*` 与桥接变量；覆盖浅/深与受影响视口；保存截图/证据到 `artifacts/ui-validation/`（gitignored）。
- **不得以“构建通过”替代 UI 验收**；受环境限制无法执行时必须在报告中写明未覆盖边界与定向复跑计划。
- **Review Gate**：UI/配置/文档改动同样须经独立 `code-quality-auditor` 审查 Pass，不得自审替代；Review 记录存 `artifacts/review-gate/`（gitignored）。
