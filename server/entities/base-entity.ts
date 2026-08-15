import 'reflect-metadata'
import { PrimaryColumn, CreateDateColumn, UpdateDateColumn, BeforeInsert } from 'typeorm'
import { snowflake } from '@/server/utils/snowflake'
import { getDateType } from '@/server/database/type'

/**
 * 基础实体类
 * 实体类字段均采用小驼峰风格，数据库字段保留下划线风格。
 */
export abstract class BaseEntity {

    @PrimaryColumn('varchar', { length: 255 })
    id: string

    @CreateDateColumn({ type: getDateType(), name: 'created_at', default: () => 'CURRENT_TIMESTAMP' })
    createdAt: Date

    @UpdateDateColumn({ type: getDateType(), name: 'updated_at', default: () => 'CURRENT_TIMESTAMP' })
    updatedAt: Date

    @BeforeInsert()
    private setId() {
        if (!this.id) {
            this.id = snowflake.generateId()
        }
    }
}
