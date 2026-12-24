/**
 * 管理端 API 请求 Schema（仅 admin 可访问）
 */
import { z } from 'zod'
import { paginationSchema } from '@/server/utils/api-response'
import { UserRole } from '@/server/entities/user.entity'

export const adminUserRoleSchema = z.enum(UserRole)

export const adminUserQuerySchema = paginationSchema.extend({
    keyword: z.string().trim().max(256).optional(),
    role: adminUserRoleSchema.optional(),
})

const adminUserPasswordSchema = z.string().min(8, '密码至少 8 个字符').max(128, '密码过长')

export const createAdminUserSchema = z.object({
    email: z.string().trim().toLowerCase().max(255).pipe(z.email('邮箱格式不正确')),
    name: z.string().trim().min(1, '名称不能为空').max(255),
    role: adminUserRoleSchema.default(UserRole.USER),
    password: adminUserPasswordSchema,
})

export const updateAdminUserSchema = z.object({
    name: z.string().trim().min(1, '名称不能为空').max(255).optional(),
    role: adminUserRoleSchema.optional(),
    password: adminUserPasswordSchema.optional(),
}).refine((value) => Object.keys(value).length > 0, '至少提供一个待更新字段')

const dateOnlySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u, '日期格式无效')

export const dailyCountQuerySchema = paginationSchema.extend({
    startDate: dateOnlySchema.optional(),
    endDate: dateOnlySchema.optional(),
}).refine(
    (value) => !value.startDate || !value.endDate || value.startDate <= value.endDate,
    '开始日期不能晚于结束日期',
)

export const recountDailyCountSchema = z.object({
    dayNum: z.coerce.number().int().min(1, '重新统计天数必须在 1-365 之间').max(365, '重新统计天数必须在 1-365 之间').default(30),
})
