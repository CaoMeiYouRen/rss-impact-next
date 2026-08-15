import 'reflect-metadata'
import { PrimaryColumn, CreateDateColumn, UpdateDateColumn, BeforeInsert } from 'typeorm'
import { snowflake } from '@/server/utils/snowflake'

/**
 * 基础实体类
 * 实体类字段均采用小驼峰风格，数据库字段保留下划线风格。
 */
export abstract class BaseEntity {

    @PrimaryColumn('varchar', { length: 255 })
    id: string

    @CreateDateColumn({ type: 'datetime', name: 'created_at' })
    createdAt: Date

    @UpdateDateColumn({ type: 'datetime', name: 'updated_at' })
    updatedAt: Date

    @BeforeInsert()
    private setId() {
        if (!this.id) {
            this.id = snowflake.generateId()
        }
    }
}
