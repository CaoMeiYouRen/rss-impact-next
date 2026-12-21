import { defineEventHandler } from 'h3'
import { successResponse } from '@/server/utils/api-response'
import { Errors } from '@/server/utils/errors'

export default defineEventHandler(() => {
    if (process.env.NODE_ENV === 'production' && process.env.ENABLE_TEST_ENDPOINT !== 'true') {
        throw Errors.notFound('接口')
    }
    return successResponse({ message: 'Hello World!' })
})
