import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { defineConfig } from '@playwright/test'
import { E2E_BASE_URL, buildE2eServerEnv } from './tests/e2e/helpers/e2e-env'

mkdirSync(path.resolve('test/.tmp'), { recursive: true })

const e2eServerCommand = process.env.E2E_SKIP_BUILD === '1'
    ? 'node .output/server/index.mjs'
    : 'pnpm run build && node .output/server/index.mjs'

export default defineConfig({
    testDir: './tests/e2e',
    fullyParallel: false,
    workers: 1,
    forbidOnly: !!process.env.CI,
    retries: process.env.CI ? 2 : 0,
    timeout: 60_000,
    expect: { timeout: 10_000 },
    reporter: [['list'], ['html', { open: 'never' }]],
    use: {
        baseURL: E2E_BASE_URL,
        locale: 'zh-CN',
        trace: 'retain-on-failure',
        screenshot: 'only-on-failure',
    },
    projects: [
        {
            name: 'desktop-1440',
            use: { browserName: 'chromium', viewport: { width: 1440, height: 900 } },
        },
        {
            name: 'tablet-768',
            use: { browserName: 'chromium', viewport: { width: 768, height: 1024 } },
        },
        {
            name: 'mobile-390',
            use: { browserName: 'chromium', viewport: { width: 390, height: 844 } },
        },
    ],
    webServer: {
        command: e2eServerCommand,
        url: `${E2E_BASE_URL}/api/health`,
        env: buildE2eServerEnv(),
        reuseExistingServer: !process.env.CI,
        timeout: 300_000,
    },
})
