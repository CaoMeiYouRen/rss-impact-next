import { describe, it, expect } from 'vitest'
import { setup, $fetch } from '@nuxt/test-utils/e2e'

describe('API test', async () => {
    await setup({
        server: true,
    })

    it('GET /api/test', async () => {
        const res = await $fetch<{ code: number, message: string, data: { message: string }, timestamp: string }>('/api/test')
        expect(res).toMatchObject({
            code: 200,
            message: '操作成功',
            data: {
                message: 'Hello World!',
            },
        })
        expect(typeof res.timestamp).toBe('string')
    })
})
