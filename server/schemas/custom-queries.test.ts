import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, it, expect } from 'vitest'
import { createCustomQuerySchema, updateCustomQuerySchema } from './custom-queries'
import { resourceQuerySchema } from './resources'

describe('自定义查询 Schema 与旧配置兼容', () => {
    const fixtures = JSON.parse(
        readFileSync(resolve(process.cwd(), 'tests/fixtures/legacy/custom-queries.json'), 'utf8'),
    ) as Record<string, unknown>[]

    it('旧版自定义查询 fixture 可通过 createCustomQuerySchema', () => {
        expect(fixtures).toHaveLength(3)
        const all = createCustomQuerySchema.parse(fixtures[0])
        expect(all).toMatchObject({
            name: '全部更新',
            scope: 'all',
            format: 'rss2.0',
            useAiSummary: false,
            appendAiSummary: false,
            categoryIds: [],
            feedIds: [],
        })
        expect(all.filter).toMatchObject({ limit: 20, time: 86400, title: '更新|发布' })
        expect(all.filterout).toMatchObject({ title: '广告' })

        const category = createCustomQuerySchema.parse(fixtures[1])
        expect(category.scope).toBe('category')
        expect(category.format).toBe('atom')
        expect(category.categoryIds).toEqual(['cat-1'])
        expect(category.useAiSummary).toBe(true)

        const feed = createCustomQuerySchema.parse(fixtures[2])
        expect(feed.scope).toBe('feed')
        expect(feed.format).toBe('json')
        expect(feed.feedIds).toEqual(['feed-1', 'feed-2'])
        expect(feed.appendAiSummary).toBe(true)
        expect(feed.filter).toMatchObject({ title: 'AI|LLM', enclosureLength: '100 MiB' })

        // 旧版关系/密钥字段不属于输入 Schema：被剥离且不进入服务端可控字段；key 仅在迁移/服务端生成
        for (const parsed of [all, category, feed]) {
            expect(parsed).not.toHaveProperty('key')
            expect(parsed).not.toHaveProperty('categories')
            expect(parsed).not.toHaveProperty('feeds')
            expect(parsed).not.toHaveProperty('userId')
        }
    })

    it('创建时应用默认值并校验 scope 与关联列表', () => {
        const parsed = createCustomQuerySchema.parse({ name: '默认查询' })
        expect(parsed).toMatchObject({
            scope: 'all',
            format: 'rss2.0',
            useAiSummary: false,
            appendAiSummary: false,
            filter: {},
            filterout: {},
            categoryIds: [],
            feedIds: [],
        })

        expect(createCustomQuerySchema.safeParse({ name: '缺少分类', scope: 'category' }).success).toBe(false)
        expect(createCustomQuerySchema.safeParse({
            name: '缺少分类',
            scope: 'category',
            categoryIds: [],
        }).success).toBe(false)
        expect(createCustomQuerySchema.safeParse({ name: '缺少订阅', scope: 'feed' }).success).toBe(false)
        expect(createCustomQuerySchema.safeParse({
            name: '缺少订阅',
            scope: 'feed',
            feedIds: [],
        }).success).toBe(false)
        expect(createCustomQuerySchema.safeParse({ name: '', scope: 'all' }).success).toBe(false)
        expect(createCustomQuerySchema.safeParse({ name: '格式错误', format: 'xml' }).success).toBe(false)
        expect(createCustomQuerySchema.safeParse({
            name: '正则错误',
            filter: { title: '[' },
        }).success).toBe(false)
    })

    it('更新 Schema 拒绝空对象/未知字段/受保护字段且不注入默认字段', () => {
        expect(updateCustomQuerySchema.safeParse({}).success).toBe(false)
        expect(updateCustomQuerySchema.safeParse({ key: 'hijack' }).success).toBe(false)
        expect(updateCustomQuerySchema.safeParse({ userId: 'victim' }).success).toBe(false)
        expect(updateCustomQuerySchema.safeParse({ unknownField: 1 }).success).toBe(false)
        const parsed = updateCustomQuerySchema.parse({
            name: '新名称',
            key: 'hijack',
            userId: 'victim',
            unknownField: 1,
        })
        expect(parsed).toEqual({ name: '新名称' })
        const minimal = updateCustomQuerySchema.parse({ name: '仅名称' })
        expect(minimal).toEqual({ name: '仅名称' })
        expect(updateCustomQuerySchema.safeParse({ scope: 'feed', feedIds: ['feed-1'] }).success).toBe(true)
        expect(updateCustomQuerySchema.safeParse({ format: 'atom' }).success).toBe(true)
        expect(updateCustomQuerySchema.safeParse({ scope: 'bad' }).success).toBe(false)
    })

    it('更新 Schema 校验已提供的 scope 与关联列表组合', () => {
        expect(updateCustomQuerySchema.safeParse({ scope: 'category', categoryIds: [] }).success).toBe(false)
        expect(updateCustomQuerySchema.safeParse({ scope: 'feed', feedIds: [] }).success).toBe(false)
        expect(updateCustomQuerySchema.safeParse({ scope: 'category' }).success).toBe(true)
        expect(updateCustomQuerySchema.safeParse({ scope: 'feed', feedIds: ['feed-1'] }).success).toBe(true)
    })
})

describe('资源查询 Schema', () => {
    it('支持分页与筛选参数并校验状态枚举', () => {
        const parsed = resourceQuerySchema.parse({ status: 'success', type: 'image/png', hash: 'abc', keyword: '图片' })
        expect(parsed).toMatchObject({
            page: 1,
            limit: 20,
            status: 'success',
            type: 'image/png',
            hash: 'abc',
            keyword: '图片',
        })
        expect(resourceQuerySchema.safeParse({ status: 'done' }).success).toBe(false)
        expect(resourceQuerySchema.safeParse({ type: 'x'.repeat(129) }).success).toBe(false)
    })
})
