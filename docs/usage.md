# RSS Impact Next 使用与配置

## 1. 当前说明

`rss-impact-next` 目前处于重构早期阶段，本文档用于统一开发环境、运行方式与配置约定。

## 2. 本地开发

### 2.1 依赖要求

- Node.js `^22.23.4 || ^24.22.1 || >=26.12.1`（对齐 `push-all-in-one@4.8.0` 的 engines 要求，同时满足 `@axe-core/playwright@4.14.1` 等最低要求；当前 CI 使用 Node 24 最新版，Docker 基座使用 Node 24.22.2，本地验证使用 Node 24.22.1；锁定的 `better-sqlite3@12.6.2` 未验证 Node 26，升级 Node 26 前需先升级原生依赖）
- 包管理器：`pnpm@11.28.5`（`packageManager` 固定，CI 与 Docker 使用同一版本）

### 2.2 安装与启动

```bash
# 安装依赖
npm install

# 启动开发服务
npm run dev
```

### 2.3 常用命令

```bash
# Lint
npm run lint

# 类型检查
npm run typecheck

# 测试
npm run test

# 覆盖率
npm run test:coverage

# 构建
npm run build
```

## 3. Docker 运行

项目包含 `Dockerfile`（Node `24.22.2-alpine3.23`、显式白名单 COPY、非 root `node` 用户、`HEALTHCHECK`）与 `docker-compose.yml`（仅绑定 `127.0.0.1:3000`、数据/下载持久化卷、必需密钥通过环境变量注入）。`.dockerignore` 排除 `.env`、`.env.*`、`.data`、`.session`、`artifacts`、测试与构建产物，禁止将本地秘密与数据库带入镜像。

基础步骤：

1. 准备必需环境变量（可写入仓库外 `.env` 或部署平台 secret）：`BETTER_AUTH_SECRET`、`BETTER_AUTH_URL`、`HEALTH_CHECK_SECRET`。
2. 按需追加安全相关配置：`TRUSTED_PROXIES`（仅当直连来源属于可信代理时才解析 `X-Forwarded-For`）、`DISABLE_REGISTRATION=true`（关闭公开注册）、`ALLOW_PRIVATE_FEED_URLS`/`ALLOW_PRIVATE_FEED_URLS_ALLOW_PRODUCTION`（默认关闭私网 RSS 源，云元数据地址始终拒绝）。
3. 执行 `docker compose up -d`（Compose 已设置 `DB_MIGRATIONS_RUN=true`，首次启动自动在 `rss-impact-data` 卷内执行迁移），通过 `docker compose ps`/健康检查确认 `/api/health` 正常。
4. 使用 `docker compose down` 停止服务（数据保留在 `rss-impact-data` 卷）。

### 3.1 镜像发布（GitHub Actions）

`.github/workflows/docker.yml` 负责测试、原生多架构构建与镜像发布：

- 触发方式：`push` 到 `master`（仅当镜像构建输入或内置 `test` 作业的 Vitest 输入变化，如 `Dockerfile`、依赖/源码、`tests/unit/**`、`vitest.config.ts` 与工作流文件变化；文档等无关改动不触发），或通过 Actions 页面 / `gh workflow run docker.yml --ref master` 手动触发（`workflow_dispatch`；构建与发布仅针对 `master` 分支，其他分支手动触发仅执行 `test`）。
- 构建阶段：先运行 `test`（`pnpm install --frozen-lockfile`、`check`、`lint`、`typecheck`、`build`、`test`）；测试通过后按矩阵在原生 runner 分别构建 `linux/amd64`（`ubuntu-latest`）与 `linux/arm64`（`ubuntu-24.04-arm`），通过 `push-by-digest=true` 推送单平台镜像并上传 digest artifact，再由独立 `publish` job 合并 manifest list 并打标签。
- 兼容性：构建步骤显式关闭 `provenance` 与 `sbom`（`provenance: false`、`sbom: false`），避免 ACR 不识别 OCI attestation manifest。
- 标签策略：`latest`、`YYYY-MM-DD`（`Asia/Shanghai`）、`sha-<短提交 SHA>`；`docker/metadata-action` 使用 `flavor: latest=false` 避免自动生成额外 latest 标签。
- ARM runner 回退：仓库为公开仓库，使用 GitHub 托管 `ubuntu-24.04-arm`；如后续不可用，应将矩阵中的 `runner` 切换为可用的自托管 `arm64` runner 标签，或暂时移除 arm64 矩阵项，不要通过 QEMU 模拟绕过。

目标镜像仓库（`<owner>` 为 GitHub 仓库所有者小写形式，工作流会自动对 `github.repository` 转小写）：

| Registry | 镜像地址 | 登录凭据 |
| :--- | :--- | :--- |
| Docker Hub | `docker.io/<owner>/rss-impact-next` | Repository secrets：`DOCKER_USERNAME`、`DOCKER_PASSWORD`（建议 Docker Hub Access Token） |
| GitHub Container Registry | `ghcr.io/<owner>/rss-impact-next` | 自动 `secrets.GITHUB_TOKEN`（工作流授予 `packages: write`） |
| 阿里云容器镜像服务（ACR） | `registry.cn-hangzhou.aliyuncs.com/<owner>/rss-impact-next` | Repository secrets：`ALIYUN_USERNAME`、`ALIYUN_PASSWORD` |

> 所需 Repository secrets 已配置为：`DOCKER_USERNAME`、`DOCKER_PASSWORD`、`ALIYUN_USERNAME`、`ALIYUN_PASSWORD`；`GITHUB_TOKEN` 由 Actions 自动注入，无需手动配置。工作流不打印、不硬编码任何凭据，最小权限为 `contents: read` 与必要的 `packages: write`。

## 4. 数据库配置

> 本节为重构期配置约定，最终以实际实现和发布说明为准。

### 4.1 支持目标

- 开发环境：优先 SQLite
- 生产环境：MySQL / PostgreSQL

### 4.2 迁移原则

1. 首先保证 SQLite 路径可用。
2. 在 MySQL/PostgreSQL 上补齐兼容验证。
3. 统一通过配置层读取数据库连接参数。

### 4.3 建议配置项

- `DATABASE_TYPE`：数据库类型
- `DATABASE_HOST`：数据库地址
- `DATABASE_PORT`：数据库端口
- `DATABASE_USERNAME`：数据库账号
- `DATABASE_PASSWORD`：数据库密码
- `DATABASE_DATABASE`：数据库名

## 5. 功能状态说明

- 已可用：Nuxt 应用、统一 API 响应与校验、TypeORM 数据库连接、Better-Auth 认证（注册/登录/会话）、caomei-ui 应用壳/认证布局、Nitro Tasks 后台任务骨架。
- UI 基座（S1.0，2026-12-21）：已接入 `caomei-ui@1.9.0` + `@lucide/vue`（Nuxt 模块、主题 token 桥接与暗色品牌 token）；全部页面已迁移至 caomei-ui，PrimeVue 已移除。
- UI 基线与认证（S1.1，2026-12-21）：根 Provider（Toast/Confirm/Tooltip/Config）、响应式应用壳（桌面侧边栏 + 移动抽屉）、登录/注册页、三态主题（light/dark/system，SSR 首帧内联脚本防闪烁）、`zh-CN`/`en-US` i18n（`prefix_except_default`）、全局鉴权路由守卫与 `isAdmin` 派生；Playwright + axe E2E/a11y 基线（`pnpm run test:e2e` / `pnpm run test:a11y`）。全部页面已迁移至 caomei-ui 并接入 i18n。
- 阶段 1 收口（S1.2–S1.4，2026-12-21）：/feeds、/categories、/articles、/ 工作台、/proxy-configs、/personal 已完成 caomei-ui 重做（含快速添加预览、OPML 导入导出、文章筛选/批量已读/详情最大化、代理 CRUD、密码修改）；PrimeVue 依赖/插件/图标/旧主题变量已全部移除，`pnpm run check` 校验残留与 i18n 词条一致性。
- 规划中：自定义查询转 RSS、Hook 引擎（通知 / Webhook / 下载 / BitTorrent / AI / 正则替换）、资源管理、管理员功能迁移。

详情请参考：

- [迁移方案](./plan/migration.md)
- [路线图](./plan/roadmap.md)
- [当前待办](./plan/todo.md)

## 6. Claude Agent Teams（实验性）

本项目支持使用 Agent Teams 进行并行协作。推荐结构：

- Lead：`@full-stack-master`
- Developer：`@developer`
- Test：`@test-engineer`
- Code Auditor：`@code-auditor`（必选，除仅文档改动外）

测试策略约定：

1. 默认仅运行与改动相关的定向测试。
2. 仅在“核心高影响改动”或“合并到 `master` 前”执行全量测试。
3. UI 验证由测试侧端到端流程承担（真实浏览器）。

审查策略约定：

1. 业务功能代码改动：必须审查。
2. 新增或修改测试用例：必须审查。
3. 仅文档改动：可跳过审查。

详细模板与会话示例见：

- [Agent Teams 指南](./agent-teams.md)
