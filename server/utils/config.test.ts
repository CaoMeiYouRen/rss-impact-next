import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { validateConfig } from './config'

const ENV_KEYS = [
    'NODE_ENV',
    'BETTER_AUTH_SECRET',
    'BETTER_AUTH_URL',
    'HEALTH_CHECK_SECRET',
    'ALLOW_PRIVATE_FEED_URLS',
    'ALLOW_PRIVATE_FEED_URLS_ALLOW_PRODUCTION',
] as const

let saved: Record<string, string | undefined> = {}

beforeEach(() => {
    saved = {}
    for (const key of ENV_KEYS) {
        saved[key] = process.env[key]
        delete process.env[key]
    }
    process.env.BETTER_AUTH_SECRET = 'test-secret-012345678901234567890123456789'
})

afterEach(() => {
    for (const key of ENV_KEYS) {
        if (saved[key] === undefined) {
            delete process.env[key]
        } else {
            process.env[key] = saved[key]
        }
    }
})

describe('validateConfig 生产配置校验', () => {
    it('生产环境缺失 BETTER_AUTH_URL 时 fail-fast', () => {
        process.env.NODE_ENV = 'production'
        expect(() => validateConfig()).toThrow('BETTER_AUTH_URL')
    })

    it('生产环境非本机地址拒绝 http BETTER_AUTH_URL', () => {
        process.env.NODE_ENV = 'production'
        process.env.BETTER_AUTH_URL = 'http://rss.example.com'
        expect(() => validateConfig()).toThrow('https')
    })

    it('生产环境允许本机 http 或公网 https', () => {
        process.env.NODE_ENV = 'production'
        process.env.BETTER_AUTH_URL = 'http://localhost:3000'
        expect(() => validateConfig()).not.toThrow()
        process.env.BETTER_AUTH_URL = 'https://rss.example.com'
        expect(() => validateConfig()).not.toThrow()
    })

    it('开发环境缺失配置仅告警不抛错', () => {
        process.env.NODE_ENV = 'development'
        expect(() => validateConfig()).not.toThrow()
    })
})
