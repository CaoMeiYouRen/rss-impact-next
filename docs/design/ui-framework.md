# UI 框架设计文档

> **2026-12-21 S1.1 状态**：`caomei-ui@1.9.0` 已作为新 UI 基座接入（`caomei-ui/nuxt` 模块 + `assets/css/main.css` token 桥接）；S1.1 已完成根 Provider、应用壳（`layouts/default.vue`、`components/layout/*`）、认证布局/页面（`layouts/auth.vue`、`pages/login.vue`、`pages/register.vue`）、三态主题、`zh-CN`/`en-US` i18n 与 Playwright/axe 基线。旧 PrimeVue 页面（`pages/feeds|categories|articles.vue`）继续按白名单共存至 S1.2/S1.3，S1.4 移除 PrimeVue 后重写本文件。新页面组件、共存白名单与 UI 验证要求见 [UI 规范](../standards/ui.md)；下方 PrimeVue 章节为迁移前现状记录。

## 1. 概述

本文档定义 RSS Impact Next 的 UI 框架技术栈、组件架构与样式规范。

### 1.1 技术选型

| 技术 | 版本 | 用途 |
|------|------|------|
| PrimeVue | 4.x | UI 组件库 |
| Aura Theme | latest | 设计主题 |
| Vue 3 | 3.5+ | 前端框架 |
| Nuxt 4 | 4.3+ | 全栈框架 |

## 2. PrimeVue 4 集成方案

### 2.1 安装与配置

```bash
pnpm add @primevue/themes primevue
```

在 `nuxt.config.ts` 中配置 PrimeVue 模块：

```typescript
// nuxt.config.ts
export default defineNuxtConfig({
  compatibilityDate: '2025-03-15',
  devtools: { enabled: true },
  modules: [
    '@nuxt/eslint',
    '@primevue/nuxt-module',
  ],
  primevue: {
    options: {
      theme: {
        preset: Aura,
        options: {
          darkModeSelector: '.dark-mode',
          cssLayer: false,
        },
      },
    },
  },
})
```

### 2.2 主题配置

PrimeVue Aura 主题提供两种预设：`Aura`（浅色）和 `AuraDark`（暗黑）。

```typescript
import Aura from '@primevue/themes/aura'
import AuraDark from '@primevue/themes/aura-dark'

// 主题切换 Composable（S1.0 起为避免与 caomei-ui 自动导入冲突，导出名为 useAppTheme）
export const useAppTheme = () => {
  const isDark = useDark({
    valueDark: 'dark',
    valueLight: 'light',
  })

  const toggleTheme = () => {
    isDark.value = !isDark.value
  }

  return {
    isDark,
    toggleTheme,
  }
}
```

## 3. 暗黑模式切换设计

### 3.1 切换机制

使用 PrimeVue 的主题切换 API 配合 `@vueuse/core` 的 `useDark`：

```vue
<!-- components/theme/ThemeSwitcher.vue -->
<script setup lang="ts">
const { isDark, toggleTheme } = useAppTheme()
</script>

<template>
  <Button
    :icon="isDark ? 'pi pi-sun' : 'pi pi-moon'"
    rounded
    text
    @click="toggleTheme"
    v-tooltip="{ value: isDark ? '切换浅色' : '切换暗黑', showDelay: 500 }"
  />
</template>
```

### 3.2 主题持久化

```typescript
// composables/use-theme.ts
export const useAppTheme = () => {
  const colorMode = useCookie('color-mode', {
    default: () => 'light',
    maxAge: 60 * 60 * 24 * 365, // 1 year
  })

  const isDark = computed({
    get: () => colorMode.value === 'dark',
    set: (value) => {
      colorMode.value = value ? 'dark' : 'light'
      if (import.meta.client) {
        document.documentElement.classList.toggle('dark-mode', value)
      }
    },
  })

  const toggleTheme = () => {
    isDark.value = !isDark.value
  }

  return {
    isDark,
    toggleTheme,
  }
}
```

### 3.3 样式隔离

确保暗黑模式样式通过 CSS 变量隔离，避免污染全局样式：

```css
/* 仅在 .dark-mode 下应用 */
.dark-mode {
  --p-primary-color: var(--p-primary-500);
  --p-text-color: var(--p-surface-0);
}
```

## 4. 布局系统设计

### 4.1 整体布局结构

```mermaid
flowchart TD
    Root[layouts/default.vue]
    Root --> Sidebar[components/layout/Sidebar.vue]
    Root --> Header[components/layout/Header.vue]
    Root --> Main[Main Content Area]
    Main --> Breadcrumb[components/layout/Breadcrumb.vue]
    Main --> Content[<slot />]
    Root --> Footer[components/layout/Footer.vue]
```

### 4.2 default.vue 布局

```vue
<!-- layouts/default.vue -->
<script setup lang="ts">
const sidebarCollapsed = ref(false)
const toggleSidebar = () => {
  sidebarCollapsed.value = !sidebarCollapsed.value
}
provide('sidebarCollapsed', readonly(sidebarCollapsed))
provide('toggleSidebar', toggleSidebar)
</script>

<template>
  <div class="layout">
    <AppSidebar :collapsed="sidebarCollapsed" />
    <div class="layout-main" :class="{ 'sidebar-collapsed': sidebarCollapsed }">
      <AppHeader @toggle-sidebar="toggleSidebar" />
      <AppBreadcrumb />
      <main class="content">
        <slot />
      </main>
      <AppFooter />
    </div>
  </div>
</template>

<style scoped>
.layout {
  display: flex;
  min-height: 100vh;
}

.layout-main {
  flex: 1;
  display: flex;
  flex-direction: column;
  transition: margin-left 0.3s ease;
}

.sidebar-collapsed {
  margin-left: var(--sidebar-width-collapsed, 4rem);
}

.content {
  flex: 1;
  padding: var(--content-padding, 1.5rem);
}
</style>
```

### 4.3 侧边栏组件设计

```vue
<!-- components/layout/AppSidebar.vue -->
<script setup lang="ts">
interface Props {
  collapsed?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  collapsed: false,
})

const navigationItems = [
  { label: '仪表盘', icon: 'pi pi-home', to: '/' },
  { label: '订阅管理', icon: 'pi pi-rss', to: '/subscriptions' },
  { label: 'Hook 配置', icon: 'pi pi-cog', to: '/hooks' },
  { label: '日志查看', icon: 'pi pi-file-text', to: '/logs' },
]
</script>

<template>
  <aside class="sidebar" :class="{ collapsed }">
    <div class="sidebar-header">
      <h1 v-if="!collapsed">RSS Impact</h1>
      <i v-else class="pi pi-rss" />
    </div>
    <nav class="sidebar-nav">
      <NuxtLink
        v-for="item in navigationItems"
        :key="item.to"
        :to="item.to"
        class="nav-item"
        active-class="active"
      >
        <i :class="item.icon" />
        <span v-if="!collapsed">{{ item.label }}</span>
      </NuxtLink>
    </nav>
  </aside>
</template>

<style scoped>
.sidebar {
  width: var(--sidebar-width, 16rem);
  background: var(--p-surface-ground);
  border-right: 1px solid var(--p-border-color);
  transition: width 0.3s ease;
  position: fixed;
  height: 100vh;
  left: 0;
  top: 0;
}

.sidebar.collapsed {
  width: var(--sidebar-width-collapsed, 4rem);
}

.sidebar-header {
  padding: 1.5rem;
  border-bottom: 1px solid var(--p-border-color);
  display: flex;
  align-items: center;
  justify-content: center;
}

.nav-item {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.75rem 1.5rem;
  color: var(--p-text-color);
  text-decoration: none;
  transition: background 0.2s;
}

.nav-item:hover,
.nav-item.active {
  background: var(--p-highlight-bg);
}
</style>
```

### 4.4 面包屑导航组件

```vue
<!-- components/layout/AppBreadcrumb.vue -->
<script setup lang="ts">
const route = useRoute()
const breadcrumbs = computed(() => {
  const paths = route.path.split('/').filter(Boolean)
  return paths.map((path, index) => ({
    label: path.charAt(0).toUpperCase() + path.slice(1),
    to: `/${paths.slice(0, index + 1).join('/')}`,
  }))
})
</script>

<template>
  <Breadcrumb :model="breadcrumbs">
    <template #item="{ item }">
      <NuxtLink :to="item.to">{{ item.label }}</NuxtLink>
    </template>
  </Breadcrumb>
</template>
```

## 5. 响应式适配策略

### 5.1 断点定义

遵循 Tailwind CSS 断点规范：

| 断点 | 屏幕宽度 | 设备类型 |
|------|----------|----------|
| sm | 640px | 移动端（横屏） |
| md | 768px | 平板（竖屏） |
| lg | 1024px | 平板（横屏）/ 小笔记本 |
| xl | 1280px | 桌面显示器 |

### 5.2 移动端适配

侧边栏在移动端默认隐藏，通过抽屉组件展示：

```vue
<!-- components/layout/AppSidebar.vue (移动端适配) -->
<script setup lang="ts">
const sidebarVisible = ref(false)
const isMobile = ref(false)

const checkMobile = () => {
  isMobile.value = window.innerWidth < 1024
}

onMounted(() => {
  checkMobile()
  window.addEventListener('resize', checkMobile)
})

watch(sidebarVisible, (visible) => {
  if (visible) {
    document.body.style.overflow = 'hidden'
  } else {
    document.body.style.overflow = ''
  }
})
</script>

<template>
  <!-- 移动端抽屉 -->
  <Drawer
    v-if="isMobile"
    v-model:visible="sidebarVisible"
    position="left"
  >
    <SidebarContent />
  </Drawer>

  <!-- 桌面端固定侧边栏 -->
  <aside v-else class="sidebar">
    <SidebarContent />
  </aside>
</template>
```

### 5.3 头部响应式按钮

```vue
<!-- components/layout/AppHeader.vue -->
<template>
  <header class="header">
    <Button
      icon="pi pi-bars"
      rounded
      text
      @click="$emit('toggle-sidebar')"
      class="lg:hidden"
    />
    <h1 class="header-title">{{ title }}</h1>
    <div class="header-actions">
      <ThemeSwitcher />
      <UserMenu />
    </div>
  </header>
</template>

<style scoped>
.header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 1rem 1.5rem;
  border-bottom: 1px solid var(--p-border-color);
}

@media (max-width: 1023px) {
  .header {
    padding: 0.75rem 1rem;
  }
}
</style>
```

## 6. 组件目录结构规划

```
components/
├── layout/              # 布局组件
│   ├── AppHeader.vue
│   ├── AppSidebar.vue
│   ├── AppBreadcrumb.vue
│   ├── AppFooter.vue
│   └── SidebarContent.vue
├── theme/               # 主题相关
│   └── ThemeSwitcher.vue
├── common/              # 通用组件
│   ├── LoadingSpinner.vue
│   ├── ErrorBoundary.vue
│   └── ConfirmDialog.vue
├── subscription/        # 订阅模块组件
│   ├── SubscriptionList.vue
│   ├── SubscriptionCard.vue
│   └── SubscriptionForm.vue
├── hook/                # Hook 模块组件
│   ├── HookList.vue
│   ├── HookEditor.vue
│   └── HookTestPanel.vue
└── log/                 # 日志模块组件
    ├── LogViewer.vue
    └── LogFilter.vue
```

## 7. 样式约定与主题变量

### 7.1 CSS 变量覆盖

在 `assets/css/main.css` 中定义项目级别变量：

```css
/* assets/css/main.css */
:root {
  /* 间距系统 */
  --spacing-xs: 0.25rem;
  --spacing-sm: 0.5rem;
  --spacing-md: 1rem;
  --spacing-lg: 1.5rem;
  --spacing-xl: 2rem;

  /* 布局尺寸 */
  --sidebar-width: 16rem;
  --sidebar-width-collapsed: 4rem;
  --header-height: 4rem;
  --content-padding: 1.5rem;

  /* 圆角 */
  --radius-sm: 0.25rem;
  --radius-md: 0.5rem;
  --radius-lg: 0.75rem;
  --radius-full: 9999px;

  /* 过渡 */
  --transition-fast: 150ms;
  --transition-base: 250ms;
  --transition-slow: 350ms;
}
```

### 7.2 PrimeVue Design Tokens

使用 PrimeVue 的 Design Tokens 进行主题定制：

```typescript
// nuxt.config.ts
primevue: {
  options: {
    theme: {
      preset: Aura,
      options: {
        darkModeSelector: '.dark-mode',
        cssLayer: false,
      },
      primary: {
        50: '{indigo.50}',
        100: '{indigo.100}',
        200: '{indigo.200}',
        300: '{indigo.300}',
        400: '{indigo.400}',
        500: '{indigo.500}',
        600: '{indigo.600}',
        700: '{indigo.700}',
        800: '{indigo.800}',
        900: '{indigo.900}',
        950: '{indigo.950}',
      },
    },
  },
}
```

### 7.3 样式编写约定

1. **组件作用域样式**：优先使用 `<style scoped>`
2. **样式组织顺序**：布局 → 盒模型 → 排版 → 装饰 → 过渡
3. **响应式使用 media query**，避免冗余类名
4. **深色适配**：通过 CSS 变量自动适配，避免硬编码颜色

```vue
<style scoped>
/* ✅ 推荐：使用变量 */
.button {
  background: var(--p-primary-color);
  padding: var(--spacing-sm) var(--spacing-md);
}

/* ❌ 避免：硬编码颜色 */
.button {
  background: #6366f1;
  padding: 0.5rem 1rem;
}
</style>
```

## 8. 验收标准

| 项目 | 标准 | 验证方法 |
|------|------|----------|
| 暗黑模式 | 无样式异常，所有组件正常显示 | 手动切换主题，逐页检查 |
| 响应式 | 移动端（<768px）布局正常 | Chrome DevTools 设备模拟 |
| 主题切换 | 切换流畅无闪烁 | 测试多次切换动画 |
| 侧边栏 | 展开/收起状态正确 | 交互测试 |
| 面包屑 | 路径正确，可点击跳转 | 多层级路由测试 |

## 9. 待实现项

- [ ] PrimeVue 4 模块安装与配置
- [ ] Aura 主题定制与 Design Tokens 配置
- [ ] 暗黑模式 Composable 实现
- [ ] 布局组件开发（Header, Sidebar, Footer）
- [ ] 响应式适配与移动端抽屉
- [ ] 样式变量体系建立

---

**文档版本**：v1.0.0
**最后更新**：2025-03-05
**维护者**：前端 UI 设计代理
