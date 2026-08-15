import path from 'path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
    test: {
        globals: true,
        environment: 'node',
        // @nuxt/test-utils 启动 Nuxt 测试服务器较慢，需配置足够超时
        testTimeout: 120000,
        hookTimeout: 300000,
    },
    resolve: {
        alias: {
            '@': path.resolve(__dirname, '.'),
            '~': path.resolve(__dirname, '.'),
        },
    },
    root: path.resolve('./'),
})
