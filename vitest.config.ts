import path from 'path'
import { configDefaults, defineConfig } from 'vitest/config'

export default defineConfig({
    test: {
        globals: true,
        environment: 'node',
        // E2E 由 Playwright 运行（pnpm test:e2e），Vitest 不收集 tests/e2e
        exclude: [...configDefaults.exclude, 'tests/e2e/**'],
        // Nuxt 集成测试串行执行，避免并发 Nuxt/Vite 构建触发客户端 manifest 竞争
        fileParallelism: false,
        // @nuxt/test-utils 启动 Nuxt 测试服务器较慢（Windows 冷启动 nuxt build 可达 ~6 分钟），需配置足够超时
        testTimeout: 120000,
        hookTimeout: 600000,
    },
    resolve: {
        alias: {
            '@': path.resolve(__dirname, '.'),
            '~': path.resolve(__dirname, '.'),
        },
    },
    root: path.resolve('./'),
})
