# API 响应与验证设计文档

## 1. 概述

本文档定义 RSS Impact Next 项目的统一 API 响应结构和请求验证机制，确保所有后端接口的一致性、可维护性和安全性。

## 2. 设计目标

- **一致性**：所有接口使用统一的响应结构
- **类型安全**：充分利用 TypeScript 类型系统
- **可验证性**：请求参数自动校验，错误信息清晰
- **可追踪性**：包含时间戳，便于调试与审计
- **可扩展性**：支持分页、流式响应等特殊场景

## 3. 核心类型定义

### 3.1 基础响应结构

```ts
/**
 * 统一 API 响应包装器
 * @template T - 响应数据类型
 */
interface ApiResponse<T = unknown> {
    /**
     * 业务状态码（非 HTTP 状态码）
     * 200: 成功
     * 400: 参数错误
     * 401: 未认证
     * 403: 无权限
     * 404: 资源不存在
     * 500: 服务异常
     */
    code: number

    /**
     * 响应消息，用户可读
     */
    message: string

    /**
     * 响应数据，可选
     */
    data?: T

    /**
     * 服务器时间戳（ISO 8601 格式）
     */
    timestamp: string
}

/**
 * 成功响应构造器
 */
function successResponse<T>(data: T, message = '操作成功'): ApiResponse<T> {
    return {
        code: 200,
        message,
        data,
        timestamp: new Date().toISOString()
    }
}

/**
 * 错误响应构造器
 */
function errorResponse(
    code: number,
    message: string,
    data?: unknown
): ApiResponse {
    return {
        code,
        message,
        data,
        timestamp: new Date().toISOString()
    }
}
```

### 3.2 分页响应结构

```ts
/**
 * 分页数据结构
 * @template T - 列表项类型
 */
interface PaginatedData<T> {
    /**
     * 当前页数据列表
     */
    items: T[]

    /**
     * 总记录数
     */
    total: number

    /**
     * 当前页码（从 1 开始）
     */
    page: number

    /**
     * 每页记录数
     */
    limit: number

    /**
     * 总页数
     */
    totalPages: number
}

/**
 * 分页响应类型
 */
type PaginatedResponse<T> = ApiResponse<PaginatedData<T>>

/**
 * 分页参数结构
 */
interface PaginationParams {
    page?: number
    limit?: number
}

/**
 * 分页响应构造器
 */
function paginatedResponse<T>(
    items: T[],
    total: number,
    page: number,
    limit: number,
    message = '查询成功'
): PaginatedResponse<T> {
    return successResponse<PaginatedData<T>>(
        {
            items,
            total,
            page,
            limit,
            totalPages: Math.ceil(total / limit)
        },
        message
    )
}
```

## 4. 状态码规范

| 状态码 | 含义 | HTTP 状态码 | 使用场景 |
|--------|------|-------------|----------|
| 200 | 成功 | 200 | 请求成功处理 |
| 400 | 参数错误 | 400 | 请求参数验证失败 |
| 401 | 未认证 | 401 | 用户未登录或令牌无效 |
| 403 | 无权限 | 403 | 用户已登录但权限不足 |
| 404 | 资源不存在 | 404 | 请求的资源不存在 |
| 409 | 资源冲突 | 409 | 资源已存在或状态冲突 |
| 429 | 请求过多 | 429 | 超过速率限制 |
| 500 | 服务异常 | 500 | 服务器内部错误 |
| 503 | 服务不可用 | 503 | 服务维护中或降级 |

## 5. 请求验证机制

### 5.1 Zod 验证封装

```ts
import { z } from 'zod'
import type { H3Event } from 'h3'

/**
 * 验证错误详情
 */
interface ValidationError {
    field: string
    message: string
}

/**
 * 验证结果类型
 */
interface ValidationResult<T> {
    success: boolean
    data?: T
    errors?: ValidationError[]
}

/**
 * 请求验证工具
 */
async function validateRequest<T extends z.ZodType>(
    event: H3Event,
    schema: T,
    source: 'body' | 'query' | 'params' = 'body'
): Promise<z.infer<T>> {
    let rawData: unknown

    try {
        switch (source) {
            case 'body':
                rawData = await readBody(event)
                break
            case 'query':
                rawData = getQuery(event)
                break
            case 'params':
                rawData = getRouterParam(event, 'id') || {}
                break
        }
    } catch (error) {
        throw createError({
            statusCode: 400,
            message: '请求数据解析失败'
        })
    }

    const result = schema.safeParse(rawData)

    if (!result.success) {
        const errors: ValidationError[] = result.error.issues.map((issue) => ({
            field: issue.path.join('.'),
            message: issue.message
        }))

        throw createError({
            statusCode: 400,
            message: '参数验证失败',
            data: { errors }
        })
    }

    return result.data
}

/**
 * 带默认值的分页参数验证
 */
const paginationSchema = z.object({
    page: z.coerce.number().int().positive().default(1),
    limit: z.coerce.number().int().positive().max(100).default(20)
})
```

### 5.2 验证流程图

```mermaid
flowchart TD
    A[接收请求] --> B{提取数据源}
    B -->|body| C[readBody]
    B -->|query| D[getQuery]
    B -->|params| E[getRouterParam]
    C --> F[Zod safeParse]
    D --> F
    E --> F
    F --> G{验证成功?}
    G -->|是| H[返回验证数据]
    G -->|否| I[构造错误响应]
    I --> J[返回 400 错误]
    H --> K[业务处理]
```

## 6. 全局错误处理

### 6.1 错误处理中间件

```ts
/**
 * 应用错误类型
 */
class AppError extends Error {
    constructor(
        public code: number,
        public message: string,
        public statusCode = 400,
        public data?: unknown
    ) {
        super(message)
    }
}

/**
 * 预定义错误
 */
const Errors = {
    unauthorized: new AppError(401, '未认证，请先登录', 401),
    forbidden: new AppError(403, '无权限访问此资源', 403),
    notFound: (resource = '资源') => new AppError(404, `${resource}不存在`, 404),
    conflict: (resource = '资源') => new AppError(409, `${resource}已存在`, 409),
    validation: (field: string, message: string) => new AppError(400, message, 400, { field }),
    internal: (message = '服务内部错误') => new AppError(500, message, 500)
}

/**
 * 全局错误处理器
 */
export default defineErrorHandler((error, event) => {
    console.error('[API Error]', error)

    // 处理 AppError
    if (error instanceof AppError) {
        setResponseStatus(event, error.statusCode)
        return errorResponse(error.code, error.message, error.data)
    }

    // 处理 Zod 验证错误
    if (error.name === 'ZodError') {
        const errors = error.issues.map((issue: any) => ({
            field: issue.path.join('.'),
            message: issue.message
        }))
        setResponseStatus(event, 400)
        return errorResponse(400, '参数验证失败', { errors })
    }

    // 处理 H3 错误
    if (error.statusCode) {
        setResponseStatus(event, error.statusCode)
        return errorResponse(
            error.statusCode,
            error.statusMessage || '请求失败'
        )
    }

    // 未知错误
    setResponseStatus(event, 500)
    return errorResponse(500, '服务内部错误')
})
```

## 7. 使用示例

### 7.1 基础 CRUD 接口

```ts
// server/api/users/index.post.ts
import { z } from 'zod'

// 定义请求 Schema
const createUserSchema = z.object({
    name: z.string().min(1).max(50),
    email: z.string().email(),
    role: z.enum(['user', 'admin']).default('user')
})

export default defineEventHandler(async (event) => {
    // 验证请求体
    const body = await validateRequest(event, createUserSchema, 'body')

    try {
        // 业务逻辑
        const user = await createUser(body)

        // 返回成功响应
        return successResponse(user, '用户创建成功')
    } catch (error) {
        // 处理唯一约束冲突
        if (error.code === 'DUPLICATE_KEY') {
            throw Errors.conflict('邮箱')
        }
        throw Errors.internal()
    }
})
```

### 7.2 分页列表接口

```ts
// server/api/posts/index.get.ts
import { z } from 'zod'

const listPostsSchema = paginationSchema.extend({
    status: z.enum(['draft', 'published', 'archived']).optional(),
    keyword: z.string().optional()
})

export default defineEventHandler(async (event) => {
    // 验证查询参数
    query = await validateRequest(event, listPostsSchema, 'query')

    // 业务逻辑
    const { items, total } = await listPosts(query)

    // 返回分页响应
    return paginatedResponse(items, total, query.page, query.limit)
})
```

### 7.3 权限检查

```ts
// server/api/admin/settings/index.put.ts
const updateSettingsSchema = z.object({
    key: z.string(),
    value: z.unknown()
})

export default defineEventHandler(async (event) => {
    // 验证用户已认证
    const user = await requireAuth(event)
    if (!user) {
        throw Errors.unauthorized
    }

    // 验证管理员权限
    if (user.role !== 'admin') {
        throw Errors.forbidden
    }

    // 验证请求体
    const body = await validateRequest(event, updateSettingsSchema, 'body')

    // 更新设置
    await updateSetting(body.key, body.value)

    return successResponse(null, '设置更新成功')
})
```

### 7.4 资源不存在处理

```ts
// server/api/posts/[id].get.ts
export default defineEventHandler(async (event) => {
    const id = getRouterParam(event, 'id')
    if (!id) {
        throw Errors.validation('id', 'ID 参数缺失')
    }

    const post = await getPostById(id)
    if (!post) {
        throw Errors.notFound('文章')
    }

    return successResponse(post)
})
```

## 8. 最佳实践

### 8.1 响应设计原则

1. **成功响应**：始终包含有意义的数据
2. **错误响应**：提供可读消息，但不暴露敏感信息
3. **时间戳**：所有响应包含 `timestamp` 字段
4. **分页**：列表接口统一使用 `PaginatedData` 结构

### 8.2 验证设计原则

1. **严格验证**：所有输入必须经过 Zod schema 验证
2. **错误聚合**：返回所有验证错误，而非首个错误
3. **类型推导**：充分利用 Zod 的类型推导能力
4. **复用 Schema**：共享的 schema 应提取为常量

### 8.3 错误处理原则

1. **分层处理**：业务逻辑与错误处理分离
2. **统一格式**：使用 `AppError` 或预定义错误
3. **日志记录**：服务端记录完整堆栈，响应只返回必要信息
4. **用户友好**：错误消息应清晰、可操作

## 9. 相关文档

- [API 规范](../standards/api.md)
- [安全规范](../standards/security.md)
- [开发规范](../standards/development.md)
