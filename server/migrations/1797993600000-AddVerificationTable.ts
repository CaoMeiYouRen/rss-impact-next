import type { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * 新增 Better-Auth verification 表（better-auth 1.7+ 需要）。
 * SQLite 使用 datetime / CURRENT_TIMESTAMP，其余引擎使用 timestamp / now()。
 */
export class AddVerificationTable1797993600000 implements MigrationInterface {
    name = 'AddVerificationTable1797993600000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        const isSqlite = queryRunner.dataSource.options.type === 'better-sqlite3'
        const isMysql = queryRunner.dataSource.options.type === 'mysql'
        const dateType = isSqlite || isMysql ? 'datetime' : 'timestamp'
        const timestampDefault = isSqlite || isMysql ? 'CURRENT_TIMESTAMP' : 'now()'
        const dateColumn = `${dateType} NOT NULL DEFAULT (${timestampDefault})`
        if (isMysql) {
            await queryRunner.query(`CREATE TABLE \`verification\` (\`id\` varchar(255) PRIMARY KEY NOT NULL, \`created_at\` ${dateColumn}, \`updated_at\` ${dateColumn}, \`identifier\` varchar(255) NOT NULL, \`value\` text NOT NULL, \`expires_at\` ${dateType} NOT NULL)`)
            await queryRunner.query(`CREATE INDEX \`idx_verification_identifier\` ON \`verification\` (\`identifier\`)`)
            return
        }
        await queryRunner.query(`CREATE TABLE "verification" ("id" varchar(255) PRIMARY KEY NOT NULL, "created_at" ${dateColumn}, "updated_at" ${dateColumn}, "identifier" varchar(255) NOT NULL, "value" text NOT NULL, "expires_at" ${dateType} NOT NULL)`)
        await queryRunner.query(`CREATE INDEX "idx_verification_identifier" ON "verification" ("identifier")`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        const isMysql = queryRunner.dataSource.options.type === 'mysql'
        await queryRunner.query(isMysql ? 'DROP TABLE IF EXISTS `verification`' : 'DROP TABLE IF EXISTS "verification"')
    }
}
