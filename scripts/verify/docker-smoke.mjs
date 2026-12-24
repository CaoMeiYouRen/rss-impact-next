#!/usr/bin/env node
/**
 * Docker 交付冒烟与备份/恢复演练脚本（真实 Docker，本地/CI 可选执行）。
 *
 * 用法：
 *   node scripts/verify/docker-smoke.mjs --build          # 构建镜像并执行冒烟
 *   node scripts/verify/docker-smoke.mjs --image <tag>    # 使用已有镜像
 *
 * 覆盖：read_only 根文件系统 + tmpfs /tmp + 数据/下载卷启动、健康检查、迁移、注册/登录/会话、
 *       feed 写入（SQLite WAL 卷可写）、根只读校验、停止重启后会话持久化、停止后备份卷数据到新卷恢复并验证登录。
 */
import { execFileSync, spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

const args = process.argv.slice(2)
const image = args.includes('--image') ? args[args.indexOf('--image') + 1] : 'rss-impact-next:3d-smoke'
const doBuild = args.includes('--build')
const runId = `${process.pid}-${Date.now()}`
const containerName = `rss-smoke-${runId}`
const restoreContainerName = `rss-smoke-restore-${runId}`
const dataVolume = `rss-smoke-data-${runId}`
const downloadVolume = `rss-smoke-downloads-${runId}`
const restoreVolume = `rss-smoke-restore-data-${runId}`
const backupDir = mkdtempSync(path.join(tmpdir(), 'rss-smoke-backup-'))
const authSecret = randomBytes(32).toString('hex')
const healthSecret = randomBytes(24).toString('hex')
const email = `smoke-${runId}@example.com`
const password = `Smoke-${randomBytes(12).toString('base64url')}!`

function redactArgs(argsList) {
    return argsList.map((arg) => {
        if (/^(?:BETTER_AUTH_SECRET|HEALTH_CHECK_SECRET|DB_PASSWORD|OIDC_CLIENT_SECRET)=/u.test(arg)) {
            return `${arg.split('=')[0]}=[REDACTED]`
        }
        return arg
    })
}

function sh(command, commandArgs, options = {}) {
    const result = spawnSync(command, commandArgs, { encoding: 'utf8', ...options })
    if (result.status !== 0) {
        throw new Error(`${command} ${redactArgs(commandArgs).join(' ')} 失败: ${result.stderr || result.stdout}`)
    }
    return result.stdout
}

function docker(argsList, options = {}) {
    return sh('docker', argsList, options)
}

function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms))
}

async function getFreePort() {
    const net = await import('node:net')
    return new Promise((resolve, reject) => {
        const server = net.createServer()
        server.listen(0, '127.0.0.1', () => {
            const address = server.address()
            const port = typeof address === 'object' && address ? address.port : 0
            server.close(() => resolve(port))
        })
        server.on('error', reject)
    })
}

async function waitForHealth(port, timeoutMs = 90_000) {
    const deadline = Date.now() + timeoutMs
    let lastError = ''
    while (Date.now() < deadline) {
        try {
            const response = await fetch(`http://127.0.0.1:${port}/api/health`)
            if (response.ok) {
                return
            }
            lastError = `HTTP ${response.status}`
        } catch (error) {
            lastError = error instanceof Error ? error.message : String(error)
        }
        await sleep(1000)
    }
    throw new Error(`容器健康检查超时: ${lastError}`)
}

function startContainer(name, volume, port) {
    docker([
        'run', '-d', '--name', name,
        '--read-only', '--tmpfs', '/tmp',
        '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges:true',
        '--init', '--pids-limit', '512', '--memory', '1g', '--cpus', '1.0',
        '-p', `127.0.0.1:${port}:3000`,
        '-v', `${volume}:/app/.data`,
        '-v', `${downloadVolume}:/app/data`,
        '-e', 'NODE_ENV=production',
        '-e', 'PORT=3000',
        '-e', `BETTER_AUTH_SECRET=${authSecret}`,
        '-e', `BETTER_AUTH_URL=http://127.0.0.1:${port}`,
        '-e', `HEALTH_CHECK_SECRET=${healthSecret}`,
        '-e', 'DB_PATH=/app/.data/rss-impact.db',
        '-e', 'DB_MIGRATIONS_RUN=true',
        '-e', 'AUTH_RATE_LIMIT_MAX=1000',
        '-e', 'RATE_LIMIT_AUTH_MAX_REQUESTS=1000',
        '-e', 'RATE_LIMIT_MAX_REQUESTS=1000',
        image,
    ])
}

async function signIn(port) {
    const response = await fetch(`http://127.0.0.1:${port}/api/auth/sign-in/email`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: `http://127.0.0.1:${port}` },
        body: JSON.stringify({ email, password }),
    })
    if (!response.ok) {
        throw new Error(`登录失败: HTTP ${response.status} ${await response.text()}`)
    }
    return response.headers.getSetCookie().map((cookie) => cookie.split(';')[0]).join('; ')
}

async function getSession(port, cookie) {
    const response = await fetch(`http://127.0.0.1:${port}/api/auth/get-session`, { headers: { cookie } })
    if (!response.ok) {
        throw new Error(`获取会话失败: HTTP ${response.status}`)
    }
    return response.json()
}

const checks = []
function check(name, condition, detail = '') {
    if (!condition) {
        throw new Error(`冒烟断言失败: ${name} ${detail}`)
    }
    checks.push(name)
}

try {
    if (doBuild) {
        console.log('[smoke] 构建镜像', image)
        const buildArgs = ['build', '-t', image]
        if (process.env.DOCKER_BUILD_NETWORK) {
            buildArgs.push('--network', process.env.DOCKER_BUILD_NETWORK)
        }
        if (process.env.NPM_REGISTRY) {
            buildArgs.push('--build-arg', `NPM_REGISTRY=${process.env.NPM_REGISTRY}`)
        }
        buildArgs.push('.')
        execFileSync('docker', buildArgs, { stdio: 'inherit' })
    }
    const port = await getFreePort()
    console.log('[smoke] 启动只读容器', containerName, 'port', port)
    startContainer(containerName, dataVolume, port)
    await waitForHealth(port)

    const health = await fetch(`http://127.0.0.1:${port}/api/health/database`, {
        headers: { authorization: `Bearer ${healthSecret}` },
    })
    check('health/database 200', health.ok, `HTTP ${health.status}`)

    const signUp = await fetch(`http://127.0.0.1:${port}/api/auth/sign-up/email`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: `http://127.0.0.1:${port}` },
        body: JSON.stringify({ name: 'Smoke User', email, password }),
    })
    check('注册用户', signUp.ok, `HTTP ${signUp.status}`)
    const cookie = await signIn(port)
    const session = await getSession(port, cookie)
    check('会话包含注册用户', session?.user?.email === email)

    const feedCreate = await fetch(`http://127.0.0.1:${port}/api/feeds`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie, origin: `http://127.0.0.1:${port}` },
        body: JSON.stringify({ url: 'https://example.com/smoke.xml', title: 'Smoke Feed', isEnabled: false }),
    })
    check('创建订阅写入 SQLite 卷', feedCreate.ok, `HTTP ${feedCreate.status}`)

    const readonlyCheck = spawnSync('docker', ['exec', containerName, 'sh', '-c', 'touch /app/should-fail'], { encoding: 'utf8' })
    check('根文件系统只读（/app 不可写）', readonlyCheck.status !== 0)
    const tmpCheck = spawnSync('docker', ['exec', containerName, 'sh', '-c', 'touch /tmp/ok'], { encoding: 'utf8' })
    check('tmpfs /tmp 可写', tmpCheck.status === 0)
    const dataFiles = docker(['exec', containerName, 'ls', '-1', '/app/.data'])
    check('SQLite 数据库位于数据卷', dataFiles.includes('rss-impact.db'))

    // 停止并重启同一容器/卷：会话与数据持久化
    docker(['stop', '-t', '30', containerName])
    docker(['start', containerName])
    await waitForHealth(port)
    const sessionAfterRestart = await getSession(port, cookie)
    check('重启后会话持久化', sessionAfterRestart?.user?.email === email)

    // 备份/恢复演练：停止容器后复制卷数据，恢复到新卷并验证登录
    docker(['stop', '-t', '30', containerName])
    docker(['cp', `${containerName}:/app/.data/.`, backupDir])
    check('备份目录包含 SQLite 数据库', readdirSync(backupDir).some((name) => name === 'rss-impact.db'))
    docker(['volume', 'create', restoreVolume])
    docker([
        'run', '--rm', '--user', 'root',
        '-v', `${restoreVolume}:/data`,
        '-v', `${backupDir}:/backup:ro`,
        image,
        'sh', '-c', 'cp -a /backup/. /data/ && chown -R node:node /data',
    ])
    const restorePort = await getFreePort()
    startContainer(restoreContainerName, restoreVolume, restorePort)
    await waitForHealth(restorePort)
    const restoreCookie = await signIn(restorePort)
    const restoreSession = await getSession(restorePort, restoreCookie)
    check('恢复后用户可登录且会话有效', restoreSession?.user?.email === email)
    const feedsResponse = await fetch(`http://127.0.0.1:${restorePort}/api/feeds`, { headers: { cookie: restoreCookie } })
    const feedsBody = await feedsResponse.json()
    check('恢复后订阅数据保留', feedsResponse.ok && feedsBody?.data?.items?.some((item) => item.title === 'Smoke Feed'))
    docker(['rm', '-f', restoreContainerName])

    console.log(JSON.stringify({ ok: true, image, checks }, null, 2))
} catch (error) {
    console.error('[smoke] 失败:', error instanceof Error ? error.message : String(error))
    process.exitCode = 1
} finally {
    for (const name of [containerName, restoreContainerName]) {
        spawnSync('docker', ['rm', '-f', name], { stdio: 'ignore' })
    }
    for (const volume of [dataVolume, downloadVolume, restoreVolume]) {
        spawnSync('docker', ['volume', 'rm', '-f', volume], { stdio: 'ignore' })
    }
    if (existsSync(backupDir)) {
        rmSync(backupDir, { recursive: true, force: true })
    }
}
