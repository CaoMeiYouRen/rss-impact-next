import { defineEventHandler } from 'h3'
import { successResponse } from '@/server/utils/api-response'

export default defineEventHandler(() => successResponse({ message: 'Hello World!' }))
