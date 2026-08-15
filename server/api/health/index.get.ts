import { defineEventHandler } from 'h3'
import { successResponse } from '@/server/utils/api-response'

export default defineEventHandler(() => successResponse({
    status: 'ok',
    version: '1.0.0',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
}, '服务运行正常'))
