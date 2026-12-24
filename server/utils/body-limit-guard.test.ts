import type { H3Event } from 'h3'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { enforceApiBodyLimit } from './body-limit-guard'
import { getServerSession } from '@/server/utils/session'

vi.mock('@/server/utils/session', () => ({
    getServerSession: vi.fn(),
}))

const mockedGetServerSession = vi.mocked(getServerSession)

function createEvent(path: string, contentLength: number): H3Event {
    const req = {
        headers: {
            'content-length': String(contentLength),
        },
        on: vi.fn(),
        removeListener: vi.fn(),
        resume: vi.fn(),
    }
    return {
        path,
        method: 'POST',
        headers: {},
        context: {},
        node: { req, res: {} },
    } as unknown as H3Event
}

describe('enforceApiBodyLimit 请求体限制守卫', () => {
    beforeEach(() => {
        mockedGetServerSession.mockReset()
    })

    it('未认证访问 /api/feeds/import 不读取/缓冲请求体，由路由返回 401', async () => {
        mockedGetServerSession.mockResolvedValue(null)
        const event = createEvent('/api/feeds/import', 16 * 1024 * 1024 + 1)
        await expect(enforceApiBodyLimit(event)).resolves.toBeUndefined()
        expect(mockedGetServerSession).toHaveBeenCalledTimes(1)
        const req = event.node.req
        expect(req.on).not.toHaveBeenCalled()
    })

    it('已认证访问 /api/feeds/import 仍执行请求体上限校验', async () => {
        mockedGetServerSession.mockResolvedValue({ user: { id: 'user-1' } } as never)
        const event = createEvent('/api/feeds/import', 16 * 1024 * 1024 + 1)
        await expect(enforceApiBodyLimit(event)).rejects.toMatchObject({ statusCode: 413 })
    })

    it('其他 API 路径不做会话预检并继续执行原有体限制', async () => {
        const event = createEvent('/api/feeds', 512 * 1024)
        await expect(enforceApiBodyLimit(event)).rejects.toMatchObject({ statusCode: 413 })
        expect(mockedGetServerSession).not.toHaveBeenCalled()
    })
})
