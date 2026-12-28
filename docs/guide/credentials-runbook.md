# 凭据准备 Runbook（Auth0/OIDC 与旧 accessToken）

> 状态：**文档与占位准备**；首次发布已按用户 2026-12-29 裁定暂缓。**本轮不创建真实凭据、不读取/打印真实 secret、不连接真实 Auth0/OIDC、不迁移旧 accessToken。**
> 关联：[迁移 Runbook](./migration-runbook.md)、[认证系统设计](../design/authentication.md)、[使用说明](../usage.md)、`.env.example`。

## 1. 凭据与配置清单（仅占位）

### 1.1 Auth0 / OIDC 第三方登录

| 变量/项 | 是否敏感 | 必填条件 | 说明/占位 |
| :--- | :---: | :--- | :--- |
| `OIDC_ISSUER` | 否 | 与 `OIDC_DISCOVERY_URL` 二选一 | 例如 `https://<tenant>.auth0.com`（自动派生 `/.well-known/openid-configuration`） |
| `OIDC_DISCOVERY_URL` | 否 | 可选（优先于 issuer 派生） | 显式 discovery URL；生产非本机地址必须 HTTPS |
| `OIDC_CLIENT_ID` | 否（仍按配置管理） | 是（启用 OIDC 时） | Auth0 Application Client ID（占位 `<client-id>`） |
| `OIDC_CLIENT_SECRET` | **是** | 是（启用 OIDC 时） | 仅经部署环境/密钥管理注入；不提交、不打印 |
| `OIDC_PROVIDER_ID` | 否 | 否（默认 `oidc`） | 迁移旧 `auth0Id` 账号时须为 `auth0`（或与 `--auth0-provider-id` 一致）；仅 `[a-z0-9_-]`、≤64、不可为 `credential` |
| `OIDC_DISPLAY_NAME` | 否 | 否（默认 `OIDC`） | 登录/注册页按钮展示名 |
| `OIDC_SCOPES` | 否 | 否（默认 `openid email profile`） | 空格分隔 |
| `BETTER_AUTH_URL` | 否 | 是 | 外部可访问地址（生产非本机强制 HTTPS）；回调地址基址 |
| `BETTER_AUTH_SECRET` | **是** | 是 | ≥32 字符随机值；仅在部署环境/密钥管理；轮换会使现有会话失效 |
| `HEALTH_CHECK_SECRET` | **是** | 生产强烈建议 | `/api/health/database` Bearer 校验；未设置时生产返回 503 |
| Auth0 Callback URL | 否 | 是 | `{BETTER_AUTH_URL}/api/auth/callback/{OIDC_PROVIDER_ID}`（如 `https://<host>/api/auth/callback/auth0`），需在 IdP 精确登记 |
| Auth0 Logout/Allowed Web Origins | 否 | 按 IdP 要求 | 按实际部署域名与 HTTPS 配置，切勿使用通配 `*` 放宽生产来源 |
| `DISABLE_REGISTRATION` | 否 | 否（默认 `false`） | `true` 同时禁止邮箱密码与 OIDC 新用户自动注册（公网建议开启并配合受控 IdP） |

行为边界（与现行实现一致）：

- 仅当 `OIDC_CLIENT_ID`、`OIDC_CLIENT_SECRET` 与 `OIDC_ISSUER` 或 `OIDC_DISCOVERY_URL` 齐备时启用第三方登录；不完整/未配置时保持仅邮箱密码登录，不报错暴露细节。
- 不按邮箱自动合并已有账号（`accountLinking.disableImplicitLinking: true`）；同邮箱未绑定会提示使用原方式登录。
- 应用不记录/回显第三方 token；`getPublicOidcProviders` 仅返回 providerId/displayName。
- 旧环境变量 `AUTH0_ISSUER_BASE_URL`/`AUTH0_CLIENT_ID`/`AUTH0_SECRET` 仅在未设置新 `OIDC_*` 时映射；旧 `AUTH0_BASE_URL` 是应用地址，不映射为 issuer。**禁用/回滚 OIDC 时必须同时清理这些旧 `AUTH0_*` 变量**（否则新变量缺失时会被自动映射回 `OIDC_*`，见 §4.3）。

### 1.2 旧库迁移临时凭据（仅迁移窗口使用）

| 变量/项 | 是否敏感 | 说明/占位 |
| :--- | :---: | :--- |
| `LEGACY_SOURCE_PASSWORD` | **是** | 旧库只读账号密码；通过 `--source-password-env` 可改名；仅临时 shell/密钥注入 |
| `LEGACY_TARGET_PASSWORD` | **是** | 新库目标账号密码；通过 `--target-password-env` 可改名；仅临时 shell/密钥注入 |
| `MIGRATION_ADMIN_PASSWORD` | **是** | 为新库管理员设置的新密码（≥8 字符）；仅迁移命令临时注入，结束后 `unset`；不写入仓库/报告 |
| 旧库只读账号 | — | 仅 SELECT/只读会话；禁止复用生产管理员账号；迁移后按需吊销/轮换 |
| 新库目标账号 | — | 仅必要 schema/写入权限；迁移后按部署需要收紧 |

### 1.3 旧 accessToken / API Token（待裁定，不在本轮范围）

- 旧 `User.accessToken` 默认不迁移（3C 已实现并写入迁移报告计数）；旧 REST API 全量兼容不是当前目标。
- 若未来确需外部 API Token：需单独立项设计新 token 模型（哈希存储、作用域、过期、轮换、吊销、审计），**不要**导出或迁移旧令牌明文，也不要复用旧 `accessToken`。
- 在用户明确裁定前，不编写迁移脚本、不读取旧 token、不提供兼容接口。

## 2. 存储位置、权限与注入方式

| 环境 | 存储位置 | 权限/纪律 |
| :--- | :--- | :--- |
| 本地开发 | 未跟踪的 `.env` 或临时 shell 环境 | `.env` 必须在 `.gitignore`；文件权限 `600`；不粘贴到聊天/Issue/日志；不提交 `.env`；`.env.example` 只放占位 |
| Docker Compose | 部署机环境变量、`env_file`（仅部署机，不入库）或密钥管理注入 | Compose 必需密钥使用 `:?` 校验；不写入 `docker-compose.yml` 或镜像 |
| 生产部署 | 平台 Secret/密钥管理（如 Kubernetes Secret、Vault、云 Secrets Manager、1Password 等） | 最小权限（仅应用运行账号/部署流水线可读）；配置变更走审计与工单 |
| CI/CD | GitHub Actions Secrets/Environment 保护 | 仅发布/部署工作流需要；不在 PR 日志打印；限制分支/Environment 审批 |

禁止事项：不把 secret 写进源码、测试夹具、文档、报告 JSON、命令行参数（`--password` 类参数不接受）、提交历史或聊天；不打印 `env`/完整配置；验证配置只检查“是否存在/格式是否正确”，不输出值。

## 3. Auth0 / OIDC 配置与联调前置

1. 在 Auth0（或目标 OIDC IdP）创建 **Regular Web Application**（测试租户与生产租户分离；占位 `<auth0-domain>`/`<client-id>`/`<client-secret>`）。
2. 配置 Allowed Callback URLs：`https://<外部域名>/api/auth/callback/<providerId>`；迁移旧账号时 `<providerId>` 用 `auth0`，并设置 `OIDC_PROVIDER_ID=auth0`。
3. 启用 OIDC 标准 scopes：`openid email profile`；确认 ID Token 含稳定 `sub` 与 `email`。
4. 部署环境注入 `OIDC_ISSUER`（或 `OIDC_DISCOVERY_URL`）、`OIDC_CLIENT_ID`、`OIDC_CLIENT_SECRET`、`BETTER_AUTH_URL`（HTTPS）、`OIDC_PROVIDER_ID`、`DISABLE_REGISTRATION` 等；本地/测试环境才允许 localhost HTTP。
5. 网络与 TLS：应用可访问 IdP discovery/token/userinfo 端点；生产禁止明文 HTTP 外部端点；代理/防火墙按最小出站放行；`DB_SSL`/`OIDC` 证书校验保持默认开启（自签证书需单独安全评估，不使用 `--*-ssl-insecure` 于生产）。
6. 真实凭据联调需用户另行授权并提供测试租户/回调地址；联调只使用测试账号，不在仓库/日志记录 client secret、授权码或 token。

### 3.1 配置预检（不打印 secret）

- 运行既有单测：`pnpm exec vitest run server/utils/oidc.test.ts server/api/auth-oidc.test.ts server/api/auth-oidc-disabled-registration.test.ts`（校验 discovery/HTTPS/providerId/`DISABLE_REGISTRATION` 行为）。
- 仅检查变量是否已注入（不输出值）：执行前关闭 shell 跟踪（`set +x`，避免 `set -x`/审计 trace 展开变量值），使用 `${VAR:+set}` 形式逐个判断，例如 `[ -n "${OIDC_CLIENT_ID:+set}" ] && echo OIDC_CLIENT_ID=set || echo OIDC_CLIENT_ID=missing`（可扩展到 `OIDC_CLIENT_SECRET`、`OIDC_ISSUER`/`OIDC_DISCOVERY_URL`、`AUTH0_*`），不要把 `env` 输出到终端日志。
- 启动应用后通过登录/注册页第三方按钮显隐与 `/api/auth-providers` 公开列表确认 provider 已在启用状态（不泄露 secret）；检查服务端日志无 OIDC 配置报错。

### 3.2 真实联调验收前置（后续授权后执行）

- [ ] 测试租户回调地址精确匹配 `{BETTER_AUTH_URL}/api/auth/callback/{OIDC_PROVIDER_ID}`；生产 HTTPS 生效。
- [ ] 新用户 OIDC 登录成功创建会话；`DISABLE_REGISTRATION=true` 时拒绝新 OIDC 注册；已有同邮箱本地账号不被自动合并并得到本地化提示。
- [ ] 迁移后的旧 `auth0Id` 账号可用相同 `sub` 绑定登录（`providerId=auth0`），会话/个人资料正常；不记录第三方 token。
- [ ] 退出登录/清除会话、错误回调（state 篡改/缺失）拒绝、IdP 不可用时回退邮箱密码登录正常。
- [ ] 日志/报告/截图无 secret、授权码、ID Token 原文。

## 4. 轮换与回滚

### 4.1 Auth0/OIDC Client Secret 轮换

1. 在 IdP 创建新 client secret（若支持多 secret 并存，保留旧 secret 短暂重叠；否则选低峰窗口）。
2. 更新部署环境/密钥管理中的 `OIDC_CLIENT_SECRET`，滚动/重启应用（非本轮操作；需授权）；确认新实例健康。
3. 使用测试账号完成 OIDC 登录验证；观察认证日志无 401/invalid_client 错误。
4. 撤销旧 secret；若异常，先回滚部署环境到上一 secret（旧 secret 未撤销前有效）并停止撤销，排查后重试。
5. 记录轮换时间、操作人、受影响实例与验证结果（不记录 secret 值）。

### 4.2 其他敏感项

- `BETTER_AUTH_SECRET`：轮换会使所有现有会话失效（需公告/低峰窗口）；生成 ≥32 字符随机值，更新密钥后重启滚动，验证登录/会话，保留回滚窗口。
- 数据库密码：先创建/更新账号密码并确保新旧短暂并行，再更新部署环境并验证连接；失败回退旧密码；迁移只读/临时账号在迁移完成后吊销。
- `MIGRATION_ADMIN_PASSWORD`：仅一次性临时注入（优先密钥管理/受控环境文件，或终端 `read -r -s` 读取后 `export`，避免写入 shell 历史与命令行）；迁移完成后 `unset` 并从密钥存储清除；管理员首次登录后按需改密。

### 4.3 禁用/回滚 OIDC

1. 在部署环境/密钥管理中**同时移除或置空全部新 OIDC 变量**：`OIDC_ISSUER`、`OIDC_DISCOVERY_URL`、`OIDC_CLIENT_ID`、`OIDC_CLIENT_SECRET`（同时配置 issuer 与 discovery 时不能只移除其一）。
2. **同时移除或置空旧环境变量兼容来源**：`AUTH0_ISSUER_BASE_URL`、`AUTH0_CLIENT_ID`、`AUTH0_SECRET`（`server/utils/env-compat.ts` 会在缺少新 OIDC 变量时自动映射这些旧变量；只清空 `OIDC_*` 而后端环境仍保留 `AUTH0_*` 时，OIDC 仍会被启用）。
3. 重启/滚动部署使配置生效；已有本地会话不受影响（除非同时轮换 `BETTER_AUTH_SECRET`）。
4. 验证并留存证据（不打印 secret）：
   - `GET /api/auth-providers` 返回空列表（无第三方 provider）；
   - 登录/注册页无第三方登录按钮；
   - 邮箱密码登录/注册仍可用，服务端日志无 OIDC 配置错误；
   - 如使用旧 `AUTH0_*`，确认映射已失效（`/api/auth-providers` 为空）。
5. 在 IdP 侧禁用应用/client；保留审计记录；重新启用前重新完成 §3 预检与联调。

## 5. 人工确认项（当前保持待授权）

- [ ] 真实 Auth0/OIDC 测试租户与凭据的提供/注入方式（不在仓库记录）。
- [ ] 真实 OIDC 联调窗口与回滚负责人。
- [ ] 旧 `accessToken`/API Token 是否需要新模型（默认不迁移、不兼容）。
- [ ] 首次发布与迁移执行授权（当前暂缓发布）。
- [ ] `AGENTS.md` 同步授权（仍未授权，不修改）。
