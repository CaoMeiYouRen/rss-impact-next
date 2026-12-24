import { describe, expect, it } from 'vitest'
import { createEmptyTarget, placeholder, quoteIdentifier, serializeValue } from './adapters.mjs'

describe('迁移适配器辅助函数', () => {
    it('按引擎引用标识符与占位符', () => {
        expect(quoteIdentifier('user', 'sqlite')).toBe('"user"')
        expect(quoteIdentifier('user', 'postgres')).toBe('"user"')
        expect(quoteIdentifier('user', 'mysql')).toBe('`user`')
        expect(quoteIdentifier('we`ird', 'mysql')).toBe('`we``ird`')
        expect(placeholder(1, 'postgres')).toBe('$1')
        expect(placeholder(2, 'mysql')).toBe('?')
        expect(placeholder(3, 'sqlite')).toBe('?')
    })

    it('布尔/空值/日期字符串按引擎序列化', () => {
        expect(serializeValue(true, 'postgres')).toBe(true)
        expect(serializeValue(false, 'postgres')).toBe(false)
        expect(serializeValue(true, 'sqlite')).toBe(1)
        expect(serializeValue(false, 'sqlite')).toBe(0)
        expect(serializeValue(true, 'mysql')).toBe(1)
        expect(serializeValue(undefined, 'mysql')).toBeNull()
        expect(serializeValue('2024-08-01 08:00:00.000', 'mysql')).toBe('2024-08-01 08:00:00.000')
    })

    it('dry-run 空目标不写入且返回空结果', async () => {
        const target = createEmptyTarget()
        expect(await target.hasTable('user')).toBe(false)
        expect(await target.existsWhere('user', { id: '1' })).toBe(false)
        expect(await target.findOne('user', { id: '1' })).toBeNull()
        await expect(target.insert('user', { id: '1' })).rejects.toThrow('dry-run')
        await expect(target.update('user', { id: '1' }, { name: 'x' })).rejects.toThrow('dry-run')
        await expect(target.deleteWhere('user', { id: '1' })).rejects.toThrow('dry-run')
        await target.begin()
        await target.commit()
        await target.rollback()
        await target.close()
    })
})
