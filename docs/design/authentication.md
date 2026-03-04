# 认证系统设计

## 1. 概述

RSS Impact Next 使用 [Better-Auth](https://better-auth.com) 作为认证框架。Better-Auth 是 TypeScript 生态中最全面的认证解决方案，是 Auth.js（原 NextAuth.js）的官方继任者。

### 1.1 设计目标

- 提供安全可靠的用户认证能力
- 支持 Email/Password 基础认证方式
- 预留 OAuth 社交登录扩展能力
- 无厂商锁定，完全自托管控制
- 支持多设备会话管理

### 1.2 技术选型

| 特性 | 选型 | 说明 |
|------|------|------|
| 认证框架 | Better-Auth | TypeScript 原生支持，框架无关 |
| 密码哈希 | bcrypt | Better-Auth 内置，工作因子可配置 |
| 会话存储 | Cookie + 数据库 | 双层存储，平衡性能与一致性 |
| Session ID | UUID v4 | 防止预测，确保唯一性 |

## 2. 架构设计

### 2.1 系统架构

```mermaid
graph TB
    subgraph Client["客户端 (Nuxt)"]
        AuthComposable["useAuth() Composable"]
        AuthClient["better-auth/client"]
    end

    subgraph Server["服务端 (Nuxt Server)"]
        APIRoute["/api/auth/*"]
        AuthInstance["auth Instance"]
    end

    subgraph Storage["存储层"]
        Postgres[(PostgreSQL)]
        Cookie["httpOnly Cookie"]
    end

    AuthComposable --> AuthClient
    AuthClient -->|HTTP Request| APIRoute
    APIRoute --> AuthInstance
    AuthInstance --> Postgres
    AuthInstance -->|setCookie| Cookie
    Cookie -->|authenticate| APIRoute

    style AuthInstance fill:#e1f5fe
    style Postgres fill:#f3e5f5
```

### 2.2 目录结构

```
server/
├── auth/
│   ├── index.ts          # Better-Auth 实例配置
│   ├── schema.ts         # 认证相关数据库 Schema
│   └── types.ts          # 认证类型扩展
├── api/
│   └── auth/
│       ├── register.post.ts
│       ├── login.post.ts
│       ├── logout.post.ts
│       └── session.get.ts
```

## 3. Better-Auth 配置

### 3.1 服务端实例

```typescript
// server/auth/index.ts
import { betterAuth } from 'better-auth'
import { postgresAdapter } from 'better-auth/adapters/postgres'
import { Pool } from 'pg'

export const auth = betterAuth({
  database: postgresAdapter(
    new Pool({
      connectionString: process.env.DATABASE_URL,
    })
  ),
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: false, // 规划中
  },
  session: {
    expiresIn: 60 * 60 * 24 * 7, // 7 天
    updateAge: 60 * 60 * 24, // 每天更新一次
    cookieCache: {
      enabled: true,
      maxAge: 5 * 60, // 缓存 5 分钟
    },
  },
  advanced: {
    cookiePrefix: 'rss_impact',
    crossSubDomainCookies: {
      enabled: false,
    },
  },
})
```

### 3.2 数据库 Schema

Better-Auth 使用 TypeORM 管理 Schema，核心表包括：

```sql
-- 用户表
CREATE TABLE user (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  name TEXT,
  createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updatedAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 会话表
CREATE TABLE session (
  id TEXT PRIMARY KEY,
  userId TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  expiresAt TIMESTAMP NOT NULL,
  token TEXT UNIQUE NOT NULL,
  ipAddress TEXT,
  userAgent TEXT,
  createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updatedAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 账户表（扩展 OAuth 使用）
CREATE TABLE account (
  id TEXT PRIMARY KEY,
  userId TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  providerId TEXT NOT NULL,
  accountId TEXT NOT NULL,
  UNIQUE(providerId, accountId)
);
```

## 4. API 端点设计

### 4.1 端点列表

| 方法 | 路径 | 描述 | 认证要求 |
|------|------|------|----------|
| POST | `/api/auth/register` | 用户注册 | 公开 |
| POST | `/api/auth/login` | 用户登录 | 公开 |
| POST | `/api/auth/logout` | 用户登出 | 必须 |
| GET | `/api/auth/session` | 获取当前会话 | 可选 |

### 4.2 注册接口

**请求：**

```http
POST /api/auth/register
Content-Type: application/json

{
  "email": "user@example.com",
  "password": "SecurePassword123!",
  "name": "Optional Name"
}
```

**响应（成功）：**

```http
201 Created
Set-Cookie: rss_impact_session_token=xxx; Path=/; HttpOnly; Secure; SameSite=Lax

{
  "user": {
    "id": "user_uuid",
    "email": "user@example.com",
    "name": "Optional Name",
    "createdAt": "2025-03-05T00:00:00.000Z"
  },
  "session": {
    "token": "session_token",
    "expiresAt": "2025-03-12T00:00:00.000Z"
  }
}
```

**响应（失败）：**

```http
400 Bad Request

{
  "error": "EMAIL_ALREADY_EXISTS",
  "message": "该邮箱已被注册"
}
```

**服务端实现：**

```typescript
// server/api/auth/register.post.ts
import { auth } from '~/server/auth'

export default defineEventHandler(async (event) => {
  const body = await readBody(event)

  const result = await auth.api.signUpEmail({
    body: {
      email: body.email,
      password: body.password,
      name: body.name,
    },
  })

  if (result.error) {
    throw createError({
      statusCode: 400,
      message: result.error.message || '注册失败',
      data: result.error,
    })
  }

  return result
})
```

### 4.3 登录接口

**请求：**

```http
POST /api/auth/login
Content-Type: application/json

{
  "email": "user@example.com",
  "password": "SecurePassword123!"
}
```

**响应（成功）：**

```http
200 OK
Set-Cookie: rss_impact_session_token=xxx; Path=/; HttpOnly; Secure; SameSite=Lax

{
  "user": {
    "id": "user_uuid",
    "email": "user@example.com",
    "name": "Optional Name"
  },
  "session": {
    "token": "session_token",
    "expiresAt": "2025-03-12T00:00:00.000Z"
  }
}
```

**响应（失败）：**

```http
401 Unauthorized

{
  "error": "INVALID_EMAIL_PASSWORD",
  "message": "邮箱或密码错误"
}
```

**服务端实现：**

```typescript
// server/api/auth/login.post.ts
import { auth } from '~/server/auth'

export default defineEventHandler(async (event) => {
  const body = await readBody(event)

  const result = await auth.api.signInEmail({
    body: {
      email: body.email,
      password: body.password,
    },
  })

  if (result.error) {
    throw createError({
      statusCode: 401,
      message: '邮箱或密码错误',
    })
  }

  return result
})
```

### 4.4 登出接口

**请求：**

```http
POST /api/auth/logout
Cookie: rss_impact_session_token=xxx
```

**响应：**

```http
200 OK
Set-Cookie: rss_impact_session_token=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0

{
  "success": true
}
```

**服务端实现：**

```typescript
// server/api/auth/logout.post.ts
import { auth } from '~/server/auth'
import { eventHandler } from 'h3'

export default defineEventHandler(async (event) => {
  const session = await auth.api.getSession({
    headers: getHeaders(event),
  })

  if (session) {
    await auth.api.revokeSession({
      body: {
        token: session.session.token,
      },
    })
  }

  return { success: true }
})
```

### 4.5 会话查询接口

**请求：**

```http
GET /api/auth/session
Cookie: rss_impact_session_token=xxx
```

**响应（已登录）：**

```http
200 OK

{
  "user": {
    "id": "user_uuid",
    "email": "user@example.com",
    "name": "Optional Name"
  },
  "session": {
    "token": "session_token",
    "expiresAt": "2025-03-12T00:00:00.000Z",
    "fresh": true
  }
}
```

**响应（未登录）：**

```http
200 OK

{
  "user": null,
  "session": null
}
```

**服务端实现：**

```typescript
// server/api/auth/session.get.ts
import { auth } from '~/server/auth'

export default defineEventHandler(async (event) => {
  const session = await auth.api.getSession({
    headers: getHeaders(event),
  })

  return session || { user: null, session: null }
})
```

## 5. 认证流程

### 5.1 注册流程

```mermaid
sequenceDiagram
    participant C as 客户端
    participant API as API Server
    participant Auth as Better-Auth
    participant DB as 数据库

    C->>API: POST /api/auth/register
    API->>API: 验证请求体
    API->>Auth: signUpEmail()
    Auth->>Auth: 密码强度校验
    Auth->>Auth: bcrypt 哈希密码
    Auth->>DB: INSERT user
    DB-->>Auth: 用户记录
    Auth->>DB: INSERT session
    DB-->>Auth: 会话记录
    Auth-->>API: 返回用户 + 会话
    API-->>C: 200 OK + Set-Cookie
```

### 5.2 登录流程

```mermaid
sequenceDiagram
    participant C as 客户端
    participant API as API Server
    participant Auth as Better-Auth
    participant DB as 数据库

    C->>API: POST /api/auth/login
    API->>API: 验证请求体
    API->>Auth: signInEmail()
    Auth->>DB: SELECT user BY email
    DB-->>Auth: 用户记录
    Auth->>Auth: bcrypt.compare()
    Auth->>DB: INSERT session
    DB-->>Auth: 会话记录
    Auth-->>API: 返回用户 + 会话
    API-->>C: 200 OK + Set-Cookie
```

### 5.3 会话验证流程

```mermaid
sequenceDiagram
    participant C as 客户端
    participant API as API Server
    participant Auth as Better-Auth
    participant Cache as Cookie Cache
    participant DB as 数据库

    C->>API: GET /api/auth/session (+ Cookie)
    API->>Auth: getSession()
    Auth->>Cache: 检查缓存
    alt 缓存命中
        Cache-->>Auth: 返回会话
    else 缓存未命中
        Auth->>DB: SELECT session BY token
        DB-->>Auth: 会话记录
        Auth->>Cache: 写入缓存
    end
    Auth-->>API: 返回用户 + 会话
    API-->>C: 200 OK
```

## 6. 客户端集成

### 6.1 Auth Client 配置

```typescript
// composables/useAuth.ts
import { createAuthClient } from 'better-auth/client'

export const authClient = createAuthClient({
  baseURL: typeof window === 'undefined'
    ? 'http://localhost:3000'
    : window.location.origin,
})

export const useAuth = () => {
  const session = useState('auth-session', () => null)
  const user = computed(() => session.value?.user)
  const isAuthenticated = computed(() => !!user.value)

  const fetchSession = async () => {
    const result = await authClient.getSession()
    session.value = result.data
  }

  const signIn = async (email: string, password: string) => {
    const result = await authClient.signIn.email({
      email,
      password,
    })
    if (result.data) {
      await fetchSession()
    }
    return result
  }

  const signUp = async (email: string, password: string, name?: string) => {
    const result = await authClient.signUp.email({
      email,
      password,
      name,
    })
    if (result.data) {
      await fetchSession()
    }
    return result
  }

  const signOut = async () => {
    await authClient.signOut()
    session.value = null
  }

  return {
    session,
    user,
    isAuthenticated,
    fetchSession,
    signIn,
    signUp,
    signOut,
  }
}
```

### 6.2 服务端会话获取

```typescript
// server/utils/session.ts
import { auth } from '~/server/auth'
import { eventHandler, getHeaders } from 'h3'

export async function getServerSession(event: H3Event) {
  return await auth.api.getSession({
    headers: getHeaders(event),
  })
}

export async function requireAuth(event: H3Event) {
  const session = await getServerSession(event)

  if (!session?.user) {
    throw createError({
      statusCode: 401,
      message: '需要登录',
    })
  }

  return session.user
}
```

### 6.3 中间件保护

```typescript
// server/middleware/auth.ts
import { eventHandler } from 'h3'
import { requireAuth } from '~/server/utils/session'

export default eventHandler(async (event) => {
  // 跳过公开路由
  if (event.path?.startsWith('/api/auth')) {
    return
  }

  // 需要认证的路由
  if (event.path?.startsWith('/api/user')) {
    await requireAuth(event)
  }
})
```

## 7. 安全考虑

### 7.1 密码安全

| 措施 | 实现 |
|------|------|
| 哈希算法 | bcrypt |
| 工作因子 | 默认 10，可通过环境变量调整 |
| 密码强度 | 前端 + 后端双重校验 |
| 密码重置 | 规划中（邮件验证码） |

### 7.2 会话安全

| 措施 | 配置 |
|------|------|
| Cookie 属性 | httpOnly + Secure + SameSite=Lax |
| 会话过期 | 7 天，每天自动刷新 |
| CSRF 保护 | SameSite Cookie + Better-Auth 内置 |
| 会话绑定 | IP + User-Agent 可选绑定 |

### 7.3 限流与防护

| 措施 | 实现 |
|------|------|
| 登录限流 | 待实现（IP 级别 5 次/分钟） |
| 注册限流 | 待实现（IP 级别 3 次/小时） |
| 暴力破解防护 | 登录失败递增延迟 |
| 日志脱敏 | 禁止记录密码、token |

### 7.4 数据保护

```typescript
// 日志脱敏示例
function sanitizeLog(data: any): any {
  const sensitiveKeys = ['password', 'token', 'cookie', 'session']
  const sanitized = { ...data }

  for (const key of sensitiveKeys) {
    if (key in sanitized) {
      sanitized[key] = '[REDACTED]'
    }
  }

  return sanitized
}
```

## 8. 环境配置

### 8.1 环境变量

```bash
# .env
DATABASE_URL=postgresql://user:password@localhost:5432/rss_impact
BETTER_AUTH_SECRET=your-super-secret-key-change-in-production
BETTER_AUTH_URL=http://localhost:3000

# 生产环境必须更换
NODE_ENV=production
```

### 8.2 安全检查清单

- [ ] 生产环境更换 `BETTER_AUTH_SECRET`
- [ ] 配置 HTTPS（Secure Cookie 生效）
- [ ] 启用登录/注册限流
- [ ] 配置 CSP 头
- [ ] 禁用 CORS 或配置白名单
- [ ] 接入错误追踪（Sentry）
- [ ] 定期审计会话表

## 9. 扩展规划

### 9.1 短期（当前迭代）

- [ ] Email/Password 认证基础实现
- [ ] 会话管理 API
- [ ] 客户端 Composable

### 9.2 中期（下一阶段）

- [ ] OAuth 社交登录（GitHub、Google）
- [ ] 邮箱验证
- [ ] 密码重置
- [ ] 多设备会话管理
- [ ] 登录限流

### 9.3 长期（未来规划）

- [ ] 两步验证（2FA/TOTP）
- [ ] 组织/团队管理
- [ ] SSO 单点登录
- [ ] WebAuthn 生物识别
- [ ] 会话分析仪表盘

## 10. 参考资料

- [Better-Auth 官方文档](https://better-auth.com)
- [Better-Auth GitHub](https://github.com/better-auth/better-auth)
- [OWASP 认证备忘单](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html)
- [项目安全规范](../standards/security.md)
