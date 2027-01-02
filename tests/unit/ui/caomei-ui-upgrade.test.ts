import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

function read(path: string): string {
    return readFileSync(resolve(process.cwd(), path), 'utf8')
}

describe('caomei-ui 1.9.2 升级契约', () => {
    it('package.json 精确锁定 1.9.2 且 lockfile 无 1.9.0/1.9.1 残留', () => {
        const pkg = JSON.parse(read('package.json')) as { dependencies: Record<string, string> }
        expect(pkg.dependencies['caomei-ui']).toBe('1.9.2')
        const lock = read('pnpm-lock.yaml')
        expect(lock).toContain('caomei-ui@1.9.2:')
        expect(lock).not.toContain('caomei-ui@1.9.0')
        expect(lock).not.toContain('caomei-ui@1.9.1')
        const workspace = read('pnpm-workspace.yaml')
        expect(workspace).toContain('- caomei-ui@1.9.2')
        expect(workspace).not.toContain('caomei-ui@1.9.0')
        expect(workspace).not.toContain('caomei-ui@1.9.1')
        expect(lock).toContain('reka-ui@2.13.1')
        expect(lock).toContain('@tanstack/vue-table@9.3.8')
        expect(lock).toContain('@tanstack/table-core@9.3.8')
    })

    it('保留并注明业务性 Select 宽度覆盖依据，避免被误当作上游 workaround 删除', () => {
        const expectedCounts: Record<string, number> = {
            'components/custom-queries/custom-query-form-drawer.vue': 2,
            'components/feeds/feed-form-drawer.vue': 3,
            'components/hooks/hook-form-drawer.vue': 6,
            'pages/admin/users.vue': 1,
        }
        for (const [file, expectedCount] of Object.entries(expectedCounts)) {
            const content = read(file)
            const count = content.split('style="--caomei-select-max-width: none"').length - 1
            expect(count, file).toBe(expectedCount)
            expect(content, file).toContain('caomei-ui 1.9.1/1.9.2 未变更 --caomei-select-max-width 契约')
        }
    })
})
