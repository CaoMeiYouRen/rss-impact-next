import { type H3Event, createError, getQuery, getRouterParam, readBody } from 'h3'
import { z } from 'zod'
import { errorResponse } from './api-response'

/**
 * 验证错误详情
 */
export interface ValidationError {
    field: string
    message: string
}

/**
 * 请求验证工具
 * @param event H3 事件对象
 * @param schema Zod Schema
 * @param source 数据源类型
 */
export async function validateRequest<T extends z.ZodType>(
    event: H3Event,
    schema: T,
    source: 'body' | 'query' | 'params' = 'body',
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
                rawData = {
                    id: getRouterParam(event, 'id') ?? undefined,
                }
                break
        }
    } catch {
        throw createError({
            statusCode: 400,
            message: '请求数据解析失败',
            data: errorResponse(400, '请求数据解析失败'),
        })
    }

    const result = schema.safeParse(rawData)

    if (!result.success) {
        const errors: ValidationError[] = result.error.issues.map((issue) => ({
            field: issue.path.join('.'),
            message: issue.message,
        }))

        throw createError({
            statusCode: 400,
            message: '参数验证失败',
            data: errorResponse(400, '参数验证失败', { errors }),
        })
    }

    return result.data
}
