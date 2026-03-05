import { Column, type ColumnOptions, Index } from 'typeorm'
import { applyDecorators } from './apply-decorators'

/**
 * 自定义列装饰器 (CustomColumn)
 * 用于解决不同数据库之间的类型兼容性问题（如 SQLite, MySQL, PostgreSQL）。
 */
export function CustomColumn(options: ColumnOptions & { index?: boolean }): PropertyDecorator {
    const dbType = process.env.DATABASE_TYPE ?? 'sqlite'
    const decorators: PropertyDecorator[] = []
    let length = Number(options.length)

    // 1. 处理 text 类型的跨数据库兼容性
    if (
        dbType !== 'mysql'
        && ['mediumtext', 'longtext'].includes(options.type as string)
    ) {
        options.type = 'text'
    }

    // 2. 针对特定数据库的调整
    if (dbType === 'sqlite') {
        if (options.type === 'bigint') {
            options.type = 'integer'
        }
    } else if (dbType === 'mysql') {
    // MySQL 索引长度限制处理
        if (options.index && length > 768) {
            length = 768
            options.length = length
        }
        // MySQL 不支持在 text/json 类型上设置长度
        if (
            ['text', 'mediumtext', 'longtext', 'simple-json', 'json'].includes(options.type as string)
            && options.length
        ) {
            delete options.length
        }
    } else if (dbType === 'postgres') {
        if (options.type === 'bigint') {
            options.type = 'integer'
        } else if (options.type === 'datetime') {
            options.type = 'timestamp with time zone'
        }
        // PostgreSQL 不支持在 text/json 类型上设置长度
        if (
            ['text', 'mediumtext', 'longtext', 'simple-json', 'json'].includes(options.type as string)
            && options.length
        ) {
            delete options.length
        }
    }

    // 3. 索引处理
    if (options.index) {
        decorators.push(Index({ unique: options.unique }))
        delete options.index
        if (options.unique) {
            delete options.unique
        }
    }

    decorators.push(Column(options))

    return applyDecorators(...decorators)
}
