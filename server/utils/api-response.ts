import { z } from 'zod'

/**
 * 统一 API 响应包装器
 * @template T - 响应数据类型
 */
export interface ApiResponse<T = unknown> {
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
 * 分页数据结构
 * @template T - 列表项类型
 */
export interface PaginatedData<T> {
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
export type PaginatedResponse<T> = ApiResponse<PaginatedData<T>>

/**
 * 分页参数结构
 */
export interface PaginationParams {
    page?: number
    limit?: number
}

/**
 * 分页参数 Schema
 */
export const paginationSchema = z.object({
    page: z.coerce.number().int().positive().default(1),
    limit: z.coerce.number().int().positive().max(100).default(20),
})

/**
 * 成功响应构造器
 */
export function successResponse<T>(data: T, message = '操作成功'): ApiResponse<T> {
    return {
        code: 200,
        message,
        data,
        timestamp: new Date().toISOString(),
    }
}

/**
 * 错误响应构造器
 */
export function errorResponse(
    code: number,
    message: string,
    data?: unknown,
): ApiResponse {
    return {
        code,
        message,
        data,
        timestamp: new Date().toISOString(),
    }
}

/**
 * 分页响应构造器
 */
export function paginatedResponse<T>(
    items: T[],
    total: number,
    page: number,
    limit: number,
    message = '查询成功',
): PaginatedResponse<T> {
    return successResponse<PaginatedData<T>>(
        {
            items,
            total,
            page,
            limit,
            totalPages: Math.ceil(total / limit),
        },
        message,
    )
}
