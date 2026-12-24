import { describe, expect, it } from 'vitest'
import { resolveDbConnectionEnv } from './env'

describe('数据库连接环境变量解析', () => {
    it('空字符串视为未设置并回退默认值', () => {
        const sqlite = resolveDbConnectionEnv({ DATABASE_TYPE: 'sqlite', DB_PATH: '', DB_PORT: '', DB_USER: '', DB_PASSWORD: '', DB_HOST: '', DB_NAME: '' })
        expect(sqlite).toMatchObject({
            dbType: 'sqlite',
            sqlitePath: '.data/rss-impact.db',
            host: 'localhost',
            user: 'postgres',
            password: undefined,
            database: 'rss_impact',
            ssl: false,
            rejectUnauthorized: true,
        })
        const mysql = resolveDbConnectionEnv({ DATABASE_TYPE: 'mysql', DB_PORT: '  ', DB_USER: '', DB_PASSWORD: '' })
        expect(mysql).toMatchObject({ port: 3306, user: 'root', password: undefined })
        const pg = resolveDbConnectionEnv({ DATABASE_TYPE: 'postgres' })
        expect(pg).toMatchObject({ port: 5432, user: 'postgres' })
    })

    it('保留显式配置并校验端口与 SSL 开关', () => {
        const config = resolveDbConnectionEnv({
            DATABASE_TYPE: 'postgres',
            DB_HOST: 'db.internal',
            DB_PORT: '15432',
            DB_USER: 'app',
            DB_PASSWORD: ' secret with space ',
            DB_NAME: 'rss_prod',
            DB_SSL: 'true',
            DB_SSL_REJECT_UNAUTHORIZED: 'false',
        })
        expect(config).toEqual({
            dbType: 'postgres',
            sqlitePath: '.data/rss-impact.db',
            host: 'db.internal',
            port: 15432,
            user: 'app',
            password: ' secret with space ',
            database: 'rss_prod',
            ssl: true,
            rejectUnauthorized: false,
        })
        expect(resolveDbConnectionEnv({ DATABASE_TYPE: 'postgres', DB_PORT: 'not-a-port' }).port).toBe(5432)
        expect(resolveDbConnectionEnv({ DATABASE_TYPE: 'mysql', DB_PORT: '70000' }).port).toBe(3306)
    })
})
