import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

function read(path: string): string {
    return readFileSync(resolve(process.cwd(), path), 'utf8')
}

describe('caomei-ui 1.9.1 升级契约', () => {
    it('package.json 精确锁定 1.9.1 且 lockfile 无 1.9.0 残留', () => {
        const pkg = JSON.parse(read('package.json')) as { dependencies: Record<string, string> }
        expect(pkg.dependencies['caomei-ui']).toBe('1.9.1')
        const lock = read('pnpm-lock.yaml')
        expect(lock).toContain('caomei-ui@1.9.1:')
        expect(lock).not.toContain('caomei-ui@1.9.0')
        const workspace = read('pnpm-workspace.yaml')
        expect(workspace).toContain('- caomei-ui@1.9.1')
        expect(workspace).not.toContain('caomei-ui@1.9.0')
    })

    it('保留并注明业务性 Select 宽度覆盖依据，避免被误当作上游 workaround 删除', () => {
        const files = [
            'components/custom-queries/custom-query-form-drawer.vue',
            'components/feeds/feed-form-drawer.vue',
            'components/hooks/hook-form-drawer.vue',
            'pages/admin/users.vue',
        ]
        for (const file of files) {
            const content = read(file)
            expect(content, file).toContain('style="--caomei-select-max-width: none"')
            expect(content, file).toContain('caomei-ui 1.9.1 未变更 --caomei-select-max-width 契约')
        }
    })
})
