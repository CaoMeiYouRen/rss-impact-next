import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

function read(path: string): string {
    return readFileSync(resolve(process.cwd(), path), 'utf8')
}

describe('容器与 CI 安全加固静态检查', () => {
    it('.dockerignore 排除本地秘密、数据与构建产物', () => {
        const ignore = read('.dockerignore').split(/\r?\n/u).map((line) => line.trim())
        for (const entry of ['.env', '.env.*', '.data', '.session', 'artifacts', '.output', '.nuxt', 'tests', 'test', 'docs', '.git']) {
            expect(ignore, entry).toContain(entry)
        }
    })

    it('Dockerfile 使用显式 COPY、Nuxt 入口、非 root 与固定 Node 版本', () => {
        const dockerfile = read('Dockerfile')
        expect(dockerfile).not.toMatch(/COPY\s+\.\s+\/app/u)
        expect(dockerfile).not.toContain('minify-docker.mjs')
        expect(dockerfile).not.toContain('<%=')
        expect(dockerfile).not.toMatch(/pnpm\s+add/u)
        expect(dockerfile).toContain('FROM node:24.22.2-alpine3.23')
        expect(dockerfile).toContain('USER node')
        expect(dockerfile).toContain('CMD ["node", ".output/server/index.mjs"]')
        expect(dockerfile).toContain('HEALTHCHECK')
        expect(dockerfile).toContain('apk add --no-cache python3 make g++')
    })

    it('Compose 要求必需密钥、仅绑定本机端口并挂载持久卷', () => {
        const compose = read('docker-compose.yml')
        expect(compose).toContain('BETTER_AUTH_SECRET:?')
        expect(compose).toContain('BETTER_AUTH_URL:?')
        expect(compose).toContain('HEALTH_CHECK_SECRET:?')
        expect(compose).toContain('127.0.0.1:3000:3000')
        expect(compose).toContain('rss-impact-data:/app/.data')
        expect(compose).toContain('DB_MIGRATIONS_RUN: "true"')
    })

    it('CI 工作流固定 pnpm/action 版本与 action SHA，docker workflow 仅以 secrets 引用登录并推送多仓库', () => {
        const testWorkflow = read('.github/workflows/test.yml')
        const releaseWorkflow = read('.github/workflows/release.yml')
        const dockerWorkflow = read('.github/workflows/docker.yml')
        const todoWorkflow = read('.github/workflows/todo.yml')
        for (const workflow of [testWorkflow, releaseWorkflow, dockerWorkflow]) {
            expect(workflow).not.toContain('version: "latest"')
            expect(workflow).toContain('version: "11.28.5"')
        }
        expect(testWorkflow).toContain('permissions:\n  contents: read')
        expect(releaseWorkflow).toContain('permissions:\n  contents: read')
        expect(releaseWorkflow).not.toContain('id-token: write')
        expect(dockerWorkflow).toContain('permissions:\n  contents: read')
        expect(dockerWorkflow).toContain('packages: write')
        expect(dockerWorkflow).toContain('secrets.DOCKER_USERNAME')
        expect(dockerWorkflow).toContain('secrets.DOCKER_PASSWORD')
        expect(dockerWorkflow).toContain('secrets.GITHUB_TOKEN')
        expect(dockerWorkflow).toContain('secrets.ALIYUN_USERNAME')
        expect(dockerWorkflow).toContain('secrets.ALIYUN_PASSWORD')
        expect(dockerWorkflow).not.toMatch(/echo[^\n]*secrets\./u)
        expect(dockerWorkflow).toContain('push-by-digest=true')
        expect(dockerWorkflow).toContain('docker buildx imagetools create')
        expect(dockerWorkflow).toContain('provenance: false')
        expect(dockerWorkflow).toContain('sbom: false')
        expect(dockerWorkflow).toContain('ubuntu-24.04-arm')
        expect(dockerWorkflow).not.toContain('docker/setup-qemu-action')
        expect(dockerWorkflow).toContain('paths:')
        expect(dockerWorkflow).not.toContain('sync-readme')
        expect(todoWorkflow).toContain('actions/checkout@')
        expect(todoWorkflow).toContain('alstr/todo-to-issue-action@')
        for (const workflow of [testWorkflow, releaseWorkflow, dockerWorkflow, todoWorkflow]) {
            for (const line of workflow.split(/\r?\n/u).filter((item) => item.includes('uses:'))) {
                expect(line, line).toMatch(/@[0-9a-f]{40}(?:\s|$|")/u)
            }
        }
    })

    it('生产构建内置迁移清单包含 verification 迁移与启动初始化中间件', () => {
        const bundled = read('server/database/migrations.ts')
        expect(bundled).toContain('InitialSchema1786791415173')
        expect(bundled).toContain('AddHookCustomQuerySchema1797907200000')
        expect(bundled).toContain('AddVerificationTable1797993600000')
        expect(bundled).toContain('AddArticleFullTextFields1800000000000')
        const middleware = read('server/middleware/database.ts')
        expect(middleware).toContain('DB_MIGRATIONS_RUN')
        expect(middleware).toContain('ensureDatabaseReady')
    })

    it('switch-models 脚本拒绝路径遍历预设名且不写入配置', () => {
        const result = spawnSync(process.execPath, ['scripts/setup/switch-models.mjs', '../../etc/passwd'], {
            cwd: resolve(process.cwd()),
            encoding: 'utf8',
        })
        expect(result.status).toBe(1)
        expect(result.stdout).not.toContain('已切换')
        expect(result.stderr).toContain('无效的预设名称')
    })

    it('package.json 固定 packageManager', () => {
        const pkg = JSON.parse(read('package.json')) as { packageManager?: string }
        expect(pkg.packageManager).toBe('pnpm@11.28.5')
    })

    it('README、规范与运行时文档的 Node 要求与 engines.node 一致，CI/Docker 固定 Node 24', () => {
        const pkg = JSON.parse(read('package.json')) as { engines?: { node?: string } }
        const enginesNode = pkg.engines?.node
        expect(enginesNode).toBeTruthy()
        if (!enginesNode) {
            throw new Error('package.json 缺少 engines.node')
        }

        const readme = read('README.md')
        expect(readme).toContain(`node \`${enginesNode}\``)
        expect(readme).toContain(`https://img.shields.io/badge/node-${encodeURIComponent(enginesNode)}-blue.svg`)
        expect(readme).not.toContain('node-%3E%3D20')

        const usage = read('docs/usage.md')
        expect(usage).toContain(`Node.js \`${enginesNode}\``)
        expect(usage).not.toContain('better-sqlite3@12.6.2')

        const standardsIndex = read('docs/standards/index.md')
        expect(standardsIndex).toContain(`Node.js \`${enginesNode}\``)
        const uiStandards = read('docs/standards/ui.md')
        expect(uiStandards).toContain(`Node.js \`${enginesNode}\``)
        expect(uiStandards).not.toContain('better-sqlite3@12.6.2')

        for (const workflowPath of ['.github/workflows/test.yml', '.github/workflows/release.yml', '.github/workflows/docker.yml']) {
            const workflow = read(workflowPath)
            const nodeVersions = workflow.split(/\r?\n/u).filter((line) => line.trim().startsWith('node-version:'))
            expect(nodeVersions.length, workflowPath).toBeGreaterThan(0)
            for (const line of nodeVersions) {
                expect(line.trim(), workflowPath).toBe('node-version: "24"')
            }
        }
        const dockerfile = read('Dockerfile')
        expect(dockerfile).toContain('FROM node:24.22.2-alpine3.23')
    })
})

describe('容器交付加固与发布门禁静态检查', () => {
    it('Compose 启用只读根、tmpfs、能力收敛、资源限制与可选环境透传', () => {
        const compose = read('docker-compose.yml')
        expect(compose).toContain('read_only: true')
        expect(compose).toMatch(/tmpfs:\s*\n\s*- \/tmp/u)
        expect(compose).toContain('security_opt:\n      - no-new-privileges:true')
        expect(compose).toContain('cap_drop:\n      - ALL')
        expect(compose).toContain('pids_limit: 512')
        expect(compose).toContain('mem_limit: ${SERVER_MEMORY_LIMIT:-1g}')
        expect(compose).toContain('cpus: ${SERVER_CPUS:-1.0}')
        expect(compose).toContain('init: true')
        expect(compose).toContain('stop_grace_period: 30s')
        for (const key of [
            'TRUSTED_PROXIES',
            'DISABLE_REGISTRATION',
            'MAX_FEEDS_PER_USER',
            'ALLOW_PRIVATE_FEED_URLS',
            'ALLOW_PRIVATE_FEED_URLS_ALLOW_PRODUCTION',
            'SSRF_GUARD_ENABLED',
            'DATABASE_TYPE',
            'DB_HOST',
            'DB_PORT',
            'DB_USER',
            'DB_PASSWORD',
            'DB_NAME',
            'DB_SSL',
            'OIDC_ISSUER',
            'OIDC_DISCOVERY_URL',
            'OIDC_CLIENT_ID',
            'OIDC_CLIENT_SECRET',
        ]) {
            expect(compose, key).toContain(`${key}: \${${key}:-`)
        }
        expect(compose).toContain('image: ${RSS_IMAGE:-rss-impact-next:local}')
    })

    it('Docker 镜像构建与推送仅在手动触发且显式 publish=true 时执行', () => {
        const dockerWorkflow = read('.github/workflows/docker.yml')
        expect(dockerWorkflow).toContain('publish:')
        expect(dockerWorkflow).toContain('default: false')
        expect(dockerWorkflow).toContain('type: boolean')
        expect(dockerWorkflow).toContain('inputs.publish == true')
        expect(dockerWorkflow.match(/inputs\.publish == true/gu)?.length).toBeGreaterThanOrEqual(2)
        expect(dockerWorkflow.match(/github\.event_name == 'workflow_dispatch'/gu)?.length).toBeGreaterThanOrEqual(2)
        expect(dockerWorkflow).not.toMatch(/if:\s*github\.ref == 'refs\/heads\/master'\s*$/mu)
    })

    it('Dockerfile 增加停止信号与可选 npm registry 构建参数', () => {
        const dockerfile = read('Dockerfile')
        expect(dockerfile).toContain('STOPSIGNAL SIGTERM')
        expect(dockerfile).toContain('ARG NPM_REGISTRY=')
        expect(dockerfile).toContain('pnpm config set registry')
    })

    it('发布工作流保持不自动发布（semantic-release 命令保持注释）', () => {
        const releaseWorkflow = read('.github/workflows/release.yml')
        const activeLines = releaseWorkflow.split('\n').filter((line) => !line.trim().startsWith('#'))
        expect(activeLines.join('\n')).not.toMatch(/\bpnpm\s+(run\s+)?release\b/u)
        expect(activeLines.join('\n')).not.toMatch(/\bsemantic-release\b/u)
    })

    it('Docker 冒烟脚本覆盖只读根、重启持久化与备份恢复演练', () => {
        const script = read('scripts/verify/docker-smoke.mjs')
        for (const text of ['--read-only', '--tmpfs', '/tmp', 'cap-drop', 'no-new-privileges', 'docker', 'backup', 'restore']) {
            expect(script, text).toContain(text)
        }
        expect(script).toContain('rss-impact.db')
        expect(script).toContain('/api/auth/get-session')
    })
})
