/**
 * 资源 Schema（zod v4）
 */

import { z } from 'zod'
import { paginationSchema } from '@/server/utils/api-response'
import { RESOURCE_STATUSES } from '@/lib/resources/constants'

export const resourceStatusSchema = z.enum(RESOURCE_STATUSES)

export const resourceQuerySchema = paginationSchema.extend({
    status: resourceStatusSchema.optional(),
    type: z.string().trim().max(128).optional(),
    hash: z.string().trim().max(128).optional(),
    keyword: z.string().trim().max(256).optional(),
})
