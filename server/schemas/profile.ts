/**
 * 个人资料更新 Schema（仅允许修改显示名称）
 */
import { z } from 'zod'

export const updateProfileSchema = z.object({
    name: z.string().trim().min(1, '名称不能为空').max(100, '名称不能超过 100 个字符'),
})
