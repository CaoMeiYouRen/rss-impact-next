# RSS Impact Next API 规范

## 1. 适用范围与路由分层

本规范适用于 `server/api/**` 下所有后端接口，以及 `server/routes/**` 下非 `/api` 开头的服务端路由。

路由分层约定：

- `server/api/**`：业务 API，统一以 `/api/*` 为前缀，遵循本规范（统一响应、校验、鉴权）。
- `server/routes/**`：非 `/api` 开头的路由，如 `robots.txt.ts`、`feed.xml.ts`、`.well-known/*`、`/sitemap.xml`。
  - 不强制使用统一 JSON 响应结构（可能返回文本、XML、文件流）。
  - 鉴权与校验规则按具体路由独立声明。

## 2. 统一响应结构

除文件下载、流式接口外，统一使用如下 JSON 结构：

```ts
interface ApiResponse<T = unknown> {
    code: number
    message: string
    data?: T
}
```

建议状态码语义：

- `200`：成功
- `400`：参数错误
- `401`：未认证
- `403`：无权限
- `404`：资源不存在
- `500`：服务异常

## 3. HTTP 方法约束

- `GET`：读取资源
- `POST`：创建资源或触发动作
- `PUT`：更新资源
- `DELETE`：删除资源

为保持一致性，暂不引入 `PATCH`。

## 4. 参数校验

- 所有输入（`query`、`params`、`body`）必须做 schema 校验。
- 推荐使用 Zod，校验失败返回统一错误响应。
- 禁止直接信任 `readBody` / `getQuery` 原始结果。

## 5. 鉴权与权限

- 认证优先使用 Cookie Session 或统一认证中间件。
- 业务 Handler 中应调用统一权限函数，避免散落的角色判定逻辑。
- 管理员接口必须显式校验管理员角色。

## 6. 分页与列表接口

列表接口统一返回：

```ts
interface PaginatedData<T> {
    items: T[]
    total: number
    page: number
    limit: number
    totalPages: number
}
```

## 7. 错误处理

- 错误信息应可读但不泄露敏感细节。
- 日志中记录错误堆栈，响应中不暴露内部实现。
- 对外部依赖失败（第三方 API、下载、AI）应返回可重试语义。

## 8. 版本与兼容性

- 破坏性变更必须在 `roadmap.md` 与发布说明中明确。
- 迁移期允许提供兼容字段，但需标注废弃计划。
