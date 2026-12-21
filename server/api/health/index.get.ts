import { defineEventHandler } from 'h3'
import { successResponse } from '@/server/utils/api-response'

export default defineEventHandler(() => successResponse({
    status: 'ok',
    timestamp: new Date().toISOString(),
}, '服务运行正常'))
