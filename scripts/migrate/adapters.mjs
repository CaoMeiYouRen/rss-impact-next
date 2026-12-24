/**
 * 迁移源/目标数据库适配器（SQLite / MySQL / PostgreSQL）。
 *
 * - 源连接只读：SQLite 使用 readonly + PRAGMA query_only，MySQL/PG 设置只读会话并只执行 SELECT。
 * - 目标写入全部参数化；标识符按引擎引用；不拼接任何值。
 */

export function quoteIdentifier(name, type) {
    if (type === 'mysql') {
        return `\`${String(name).replace(/`/g, '``')}\``
    }
    return `"${String(name).replace(/"/g, '""')}"`
}

export function placeholder(index, type) {
    return type === 'postgres' ? `$${index}` : '?'
}

export function serializeValue(value, type) {
    if (value === undefined) {
        return null
    }
    if (typeof value === 'boolean') {
        if (type === 'postgres') {
            return value
        }
        return value ? 1 : 0
    }
    return value
}

function normalizeRow(row) {
    if (!row || typeof row !== 'object') {
        return {}
    }
    return row
}

function sqliteConfig(options) {
    if (!options.file) {
        throw new Error('SQLite 需要提供文件路径')
    }
    return options
}

export async function createSourceReader(options) {
    const type = options.type ?? 'sqlite'
    if (type === 'sqlite') {
        sqliteConfig(options)
        const { default: Database } = await import('better-sqlite3')
        const db = new Database(options.file, { readonly: true, fileMustExist: true })
        db.pragma('query_only = ON')
        return {
            async hasTable(table) {
                const row = db.prepare('SELECT name FROM sqlite_master WHERE type = \'table\' AND name = ?').get(table)
                return Boolean(row)
            },
            async readTable(table) {
                return db.prepare(`SELECT * FROM ${quoteIdentifier(table, 'sqlite')}`).all().map(normalizeRow)
            },
            async close() {
                db.close()
            },
        }
    }
    if (type === 'mysql') {
        const { createConnection } = await import('mysql2/promise')
        const connection = await createConnection({
            host: options.host,
            port: Number(options.port ?? 3306),
            user: options.user,
            password: options.password,
            database: options.database,
            dateStrings: true,
            supportBigNumbers: true,
            bigNumberStrings: true,
            ssl: options.ssl ? { rejectUnauthorized: !options.sslInsecure } : undefined,
        })
        await connection.query('SET SESSION TRANSACTION READ ONLY')
        return {
            async hasTable(table) {
                const [rows] = await connection.query(
                    'SELECT 1 FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = ? LIMIT 1',
                    [table],
                )
                return Array.isArray(rows) && rows.length > 0
            },
            async readTable(table) {
                const [rows] = await connection.query(`SELECT * FROM ${quoteIdentifier(table, 'mysql')}`)
                return Array.isArray(rows) ? rows.map(normalizeRow) : []
            },
            async close() {
                await connection.end()
            },
        }
    }
    if (type === 'postgres') {
        const pgModule = await import('pg')
        const Client = pgModule.default?.Client ?? pgModule.Client
        const pgTypes = pgModule.types ?? pgModule.default?.types
        if (pgTypes?.setTypeParser) {
            // 保留原始日期/时间字符串，避免 Date→ISO 在跨引擎（尤其 MySQL DATETIME）写入失败与时区偏移
            for (const oid of [1082, 1114, 1184]) {
                pgTypes.setTypeParser(oid, (value) => value)
            }
        }
        const client = new Client({
            host: options.host,
            port: Number(options.port ?? 5432),
            user: options.user,
            password: options.password,
            database: options.database,
            ssl: options.ssl ? { rejectUnauthorized: !options.sslInsecure } : undefined,
        })
        await client.connect()
        await client.query('SET SESSION CHARACTERISTICS AS TRANSACTION READ ONLY')
        return {
            async hasTable(table) {
                const result = await client.query(
                    'SELECT 1 FROM information_schema.tables WHERE table_schema = current_schema() AND table_name = $1 LIMIT 1',
                    [table],
                )
                return result.rowCount > 0
            },
            async readTable(table) {
                const result = await client.query(`SELECT * FROM ${quoteIdentifier(table, 'postgres')}`)
                return result.rows.map(normalizeRow)
            },
            async close() {
                await client.end()
            },
        }
    }
    throw new Error(`不支持的源数据库类型: ${type}`)
}

async function createQueryTarget(connection, type, options) {
    const query = async (sql, params = []) => {
        if (type === 'mysql') {
            const [rows] = await connection.query(sql, params)
            return rows
        }
        const result = await connection.query(sql, params)
        return result.rows
    }
    const buildWhere = (where) => {
        const entries = Object.entries(where)
        const clauses = entries.map(([key], index) => `${quoteIdentifier(key, type)} = ${placeholder(index + 1, type)}`)
        const params = entries.map(([, value]) => serializeValue(value, type))
        return { sql: clauses.join(' AND '), params }
    }
    return {
        async hasTable(table) {
            if (type === 'mysql') {
                const rows = await query(
                    'SELECT 1 FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = ? LIMIT 1',
                    [table],
                )
                return Array.isArray(rows) && rows.length > 0
            }
            const rows = await query(
                'SELECT 1 FROM information_schema.tables WHERE table_schema = current_schema() AND table_name = $1 LIMIT 1',
                [table],
            )
            return Array.isArray(rows) && rows.length > 0
        },
        async existsWhere(table, where) {
            const { sql, params } = buildWhere(where)
            const rows = await query(`SELECT 1 AS found FROM ${quoteIdentifier(table, type)} WHERE ${sql} LIMIT 1`, params)
            return Array.isArray(rows) && rows.length > 0
        },
        async findOne(table, where) {
            const { sql, params } = buildWhere(where)
            const rows = await query(`SELECT * FROM ${quoteIdentifier(table, type)} WHERE ${sql} LIMIT 1`, params)
            return Array.isArray(rows) && rows.length > 0 ? normalizeRow(rows[0]) : null
        },
        async insert(table, row) {
            const entries = Object.entries(row)
            const columns = entries.map(([key]) => quoteIdentifier(key, type)).join(', ')
            const placeholders = entries.map(([, value], index) => placeholder(index + 1, type)).join(', ')
            const params = entries.map(([, value]) => serializeValue(value, type))
            await query(
                `INSERT INTO ${quoteIdentifier(table, type)} (${columns}) VALUES (${placeholders})`,
                params,
            )
        },
        async update(table, where, values) {
            const valueEntries = Object.entries(values)
            const setSql = valueEntries
                .map(([key], index) => `${quoteIdentifier(key, type)} = ${placeholder(index + 1, type)}`)
                .join(', ')
            const whereBuilt = buildWhere(where)
            const params = [
                ...valueEntries.map(([, value]) => serializeValue(value, type)),
                ...whereBuilt.params,
            ]
            const offset = valueEntries.length
            const whereSql = Object.keys(where)
                .map((key, index) => `${quoteIdentifier(key, type)} = ${placeholder(offset + index + 1, type)}`)
                .join(' AND ')
            await query(`UPDATE ${quoteIdentifier(table, type)} SET ${setSql} WHERE ${whereSql}`, params)
        },
        async deleteWhere(table, where) {
            const { sql, params } = buildWhere(where)
            await query(`DELETE FROM ${quoteIdentifier(table, type)} WHERE ${sql}`, params)
        },
        async begin() {
            await query(type === 'mysql' ? 'START TRANSACTION' : 'BEGIN')
        },
        async commit() {
            await query('COMMIT')
        },
        async rollback() {
            try {
                await query('ROLLBACK')
            } catch {
                // 忽略回滚失败
            }
        },
        async close() {
            await connection.end()
        },
    }
}

export async function createTargetWriter(options) {
    const type = options.type ?? 'sqlite'
    const readOnly = Boolean(options.readOnly)
    if (type === 'sqlite') {
        sqliteConfig(options)
        const { default: Database } = await import('better-sqlite3')
        const db = new Database(options.file, readOnly ? { readonly: true, fileMustExist: true } : { fileMustExist: true })
        if (readOnly) {
            db.pragma('query_only = ON')
        }
        return {
            async hasTable(table) {
                const row = db.prepare('SELECT name FROM sqlite_master WHERE type = \'table\' AND name = ?').get(table)
                return Boolean(row)
            },
            async existsWhere(table, where) {
                const entries = Object.entries(where)
                const clauses = entries.map(([key]) => `${quoteIdentifier(key, 'sqlite')} = ?`).join(' AND ')
                const params = entries.map(([, value]) => serializeValue(value, 'sqlite'))
                const row = db.prepare(`SELECT 1 AS found FROM ${quoteIdentifier(table, 'sqlite')} WHERE ${clauses} LIMIT 1`).get(...params)
                return Boolean(row)
            },
            async findOne(table, where) {
                const entries = Object.entries(where)
                const clauses = entries.map(([key]) => `${quoteIdentifier(key, 'sqlite')} = ?`).join(' AND ')
                const params = entries.map(([, value]) => serializeValue(value, 'sqlite'))
                const row = db.prepare(`SELECT * FROM ${quoteIdentifier(table, 'sqlite')} WHERE ${clauses} LIMIT 1`).get(...params)
                return row ? normalizeRow(row) : null
            },
            async insert(table, row) {
                if (readOnly) {
                    throw new Error('目标为只读模式，不能写入')
                }
                const entries = Object.entries(row)
                const columns = entries.map(([key]) => quoteIdentifier(key, 'sqlite')).join(', ')
                const placeholders = entries.map(() => '?').join(', ')
                const params = entries.map(([, value]) => serializeValue(value, 'sqlite'))
                db.prepare(`INSERT INTO ${quoteIdentifier(table, 'sqlite')} (${columns}) VALUES (${placeholders})`).run(...params)
            },
            async update(table, where, values) {
                if (readOnly) {
                    throw new Error('目标为只读模式，不能写入')
                }
                const valueEntries = Object.entries(values)
                const setSql = valueEntries.map(([key]) => `${quoteIdentifier(key, 'sqlite')} = ?`).join(', ')
                const whereEntries = Object.entries(where)
                const whereSql = whereEntries.map(([key]) => `${quoteIdentifier(key, 'sqlite')} = ?`).join(' AND ')
                const params = [
                    ...valueEntries.map(([, value]) => serializeValue(value, 'sqlite')),
                    ...whereEntries.map(([, value]) => serializeValue(value, 'sqlite')),
                ]
                db.prepare(`UPDATE ${quoteIdentifier(table, 'sqlite')} SET ${setSql} WHERE ${whereSql}`).run(...params)
            },
            async deleteWhere(table, where) {
                if (readOnly) {
                    throw new Error('目标为只读模式，不能写入')
                }
                const entries = Object.entries(where)
                const whereSql = entries.map(([key]) => `${quoteIdentifier(key, 'sqlite')} = ?`).join(' AND ')
                const params = entries.map(([, value]) => serializeValue(value, 'sqlite'))
                db.prepare(`DELETE FROM ${quoteIdentifier(table, 'sqlite')} WHERE ${whereSql}`).run(...params)
            },
            async begin() {
                db.exec('BEGIN')
            },
            async commit() {
                db.exec('COMMIT')
            },
            async rollback() {
                try {
                    db.exec('ROLLBACK')
                } catch {
                    // 忽略回滚失败
                }
            },
            async close() {
                db.close()
            },
        }
    }
    if (type === 'mysql') {
        const { createConnection } = await import('mysql2/promise')
        const connection = await createConnection({
            host: options.host,
            port: Number(options.port ?? 3306),
            user: options.user,
            password: options.password,
            database: options.database,
            dateStrings: true,
            supportBigNumbers: true,
            bigNumberStrings: true,
            ssl: options.ssl ? { rejectUnauthorized: !options.sslInsecure } : undefined,
        })
        if (readOnly) {
            await connection.query('SET SESSION TRANSACTION READ ONLY')
        }
        return createQueryTarget(connection, 'mysql', options)
    }
    if (type === 'postgres') {
        const pgModule = await import('pg')
        const Client = pgModule.default?.Client ?? pgModule.Client
        const client = new Client({
            host: options.host,
            port: Number(options.port ?? 5432),
            user: options.user,
            password: options.password,
            database: options.database,
            ssl: options.ssl ? { rejectUnauthorized: !options.sslInsecure } : undefined,
        })
        await client.connect()
        if (readOnly) {
            await client.query('SET SESSION CHARACTERISTICS AS TRANSACTION READ ONLY')
        }
        return createQueryTarget(client, 'postgres', options)
    }
    throw new Error(`不支持的目标数据库类型: ${type}`)
}

/** 目标 SQLite 文件不存在且 dry-run 时的空目标（不创建文件、不写入） */
export function createEmptyTarget() {
    return {
        async hasTable() {
            return false
        },
        async existsWhere() {
            return false
        },
        async findOne() {
            return null
        },
        async insert() {
            throw new Error('dry-run 不允许写入')
        },
        async update() {
            throw new Error('dry-run 不允许写入')
        },
        async deleteWhere() {
            throw new Error('dry-run 不允许写入')
        },
        async begin() {},
        async commit() {},
        async rollback() {},
        async close() {},
    }
}
