/**
 * 应用错误类型
 */
export class AppError extends Error {
    public code: number
    public statusCode: number
    public data?: unknown

    constructor(
        code: number,
        message: string,
        statusCode = 400,
        data?: unknown,
    ) {
        super(message)
        this.name = 'AppError'
        this.code = code
        this.statusCode = statusCode
        this.data = data
    }
}

/**
 * 预定义错误
 */
export const Errors = {
    unauthorized: new AppError(401, '未认证，请先登录', 401),
    forbidden: new AppError(403, '无权限访问此资源', 403),
    notFound: (resource = '资源'): AppError => new AppError(404, `${resource}不存在`, 404),
    conflict: (resource = '资源'): AppError => new AppError(409, `${resource}已存在`, 409),
    validation: (field: string, message: string): AppError => new AppError(400, message, 400, { field }),
    internal: (message = '服务内部错误'): AppError => new AppError(500, message, 500),
    badRequest: (message = '请求参数错误'): AppError => new AppError(400, message, 400),
    tooManyRequests: (message = '请求过于频繁，请稍后再试'): AppError => new AppError(429, message, 429),
}
