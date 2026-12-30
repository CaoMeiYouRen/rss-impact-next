import type { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Article 新增全文抓取状态字段：full_text_status / full_text_source / full_text_score。
 *
 * 旧数据按默认值 `skipped` 兼容；三引擎使用兼容的列类型与默认值（float/double precision/real 均可由 float 映射）。
 */
export class AddArticleFullTextFields1800000000000 implements MigrationInterface {
    name = 'AddArticleFullTextFields1800000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        const isMysql = queryRunner.dataSource.options.type === 'mysql'
        const quote = (identifier: string): string => isMysql ? `\`${identifier}\`` : `"${identifier}"`
        await queryRunner.query(`ALTER TABLE ${quote('article')} ADD COLUMN ${quote('full_text_status')} varchar(32) NOT NULL DEFAULT 'skipped'`)
        await queryRunner.query(`ALTER TABLE ${quote('article')} ADD COLUMN ${quote('full_text_source')} varchar(32)`)
        await queryRunner.query(`ALTER TABLE ${quote('article')} ADD COLUMN ${quote('full_text_score')} float`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        const isMysql = queryRunner.dataSource.options.type === 'mysql'
        const quote = (identifier: string): string => isMysql ? `\`${identifier}\`` : `"${identifier}"`
        await queryRunner.query(`ALTER TABLE ${quote('article')} DROP COLUMN ${quote('full_text_score')}`)
        await queryRunner.query(`ALTER TABLE ${quote('article')} DROP COLUMN ${quote('full_text_source')}`)
        await queryRunner.query(`ALTER TABLE ${quote('article')} DROP COLUMN ${quote('full_text_status')}`)
    }
}
