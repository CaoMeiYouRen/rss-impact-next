import { describe, it, expect } from 'vitest'
import { setup, $fetch } from '@nuxt/test-utils/e2e'

describe('API test', async () => {
    await setup({
        server: true,
        setupTimeout: 600000,
        teardownTimeout: 120000,
        env: {
            DATABASE_TYPE: 'sqlite',
            DB_PATH: 'test/.tmp/basic-api-test.db',
            DB_MIGRATIONS_RUN: 'true',
            BETTER_AUTH_SECRET: 'rss-impact-next-basic-test-secret-0123456789',
            BETTER_AUTH_URL: 'http://localhost:3000',
            ENABLE_TEST_ENDPOINT: 'true',
        },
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
