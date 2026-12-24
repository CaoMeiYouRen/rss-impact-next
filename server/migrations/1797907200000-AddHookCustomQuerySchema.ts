import type { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * 新增 Hook / HookLog / CustomQuery / Resource / DailyCount 表与显式连接表。
 *
 * SQLite 使用 datetime / 0|1 布尔默认值，PostgreSQL 使用 timestamp / false|true 与 now()，
 * MySQL 使用反引号标识符与 0/1 布尔默认值；JSON 列使用表达式默认值 `'{}'` 兼容多引擎。
 */
export class AddHookCustomQuerySchema1797907200000 implements MigrationInterface {
    name = 'AddHookCustomQuerySchema1797907200000'

    private buildUpQueries(isSqlite: boolean): string[] {
        const dateType = isSqlite ? 'datetime' : 'timestamp'
        const timestampDefault = isSqlite ? 'CURRENT_TIMESTAMP' : 'now()'
        const dateColumn = `${dateType} NOT NULL DEFAULT (${timestampDefault})`
        const nullableDateColumn = `${dateType}`
        const boolDefault = (value: boolean): string => {
            let defaultValue = String(value)
            if (isSqlite) {
                defaultValue = value ? '1' : '0'
            }
            return `boolean NOT NULL DEFAULT (${defaultValue})`
        }
        const baseColumns = `"id" varchar(255) PRIMARY KEY NOT NULL, "created_at" ${dateColumn}, "updated_at" ${dateColumn}`

        return [
            `CREATE TABLE "hook" (${baseColumns}, "user_id" varchar(255) NOT NULL, "name" varchar(256) NOT NULL, "type" varchar(128) NOT NULL, "config" json NOT NULL DEFAULT ('{}'), "filter" json NOT NULL DEFAULT ('{}'), "filterout" json NOT NULL DEFAULT ('{}'), "is_reversed" ${boolDefault(false)}, "proxy_config_id" varchar(255), CONSTRAINT "FK_hook_proxy_config" FOREIGN KEY ("proxy_config_id") REFERENCES "proxy_config" ("id") ON DELETE SET NULL ON UPDATE NO ACTION)`,
            `CREATE INDEX "idx_hook_user_id" ON "hook" ("user_id")`,
            `CREATE INDEX "idx_hook_name" ON "hook" ("name")`,

            `CREATE TABLE "hook_log" (${baseColumns}, "user_id" varchar(255) NOT NULL, "hook_id" varchar(255), "feed_id" varchar(255), "type" varchar(16) NOT NULL, "status" varchar(16) NOT NULL, "status_code" integer, "status_text" varchar(128), "data" json, "headers" json, "retry_count" integer NOT NULL DEFAULT (0), CONSTRAINT "FK_hook_log_hook" FOREIGN KEY ("hook_id") REFERENCES "hook" ("id") ON DELETE SET NULL ON UPDATE NO ACTION, CONSTRAINT "FK_hook_log_feed" FOREIGN KEY ("feed_id") REFERENCES "feed" ("id") ON DELETE SET NULL ON UPDATE NO ACTION)`,
            `CREATE INDEX "idx_hook_log_user_id" ON "hook_log" ("user_id")`,
            `CREATE INDEX "idx_hook_log_feed_created" ON "hook_log" ("feed_id", "created_at")`,
            `CREATE INDEX "idx_hook_log_hook_id" ON "hook_log" ("hook_id")`,

            `CREATE TABLE "custom_query" (${baseColumns}, "user_id" varchar(255) NOT NULL, "name" varchar(256) NOT NULL, "scope" varchar(32) NOT NULL DEFAULT ('all'), "format" varchar(32) NOT NULL DEFAULT ('rss2.0'), "use_ai_summary" ${boolDefault(false)}, "append_ai_summary" ${boolDefault(false)}, "key" varchar(256), "filter" json NOT NULL DEFAULT ('{}'), "filterout" json NOT NULL DEFAULT ('{}'))`,
            `CREATE INDEX "idx_custom_query_user_id" ON "custom_query" ("user_id")`,
            `CREATE UNIQUE INDEX "idx_custom_query_key" ON "custom_query" ("key")`,

            `CREATE TABLE "resource" (${baseColumns}, "user_id" varchar(255) NOT NULL, "url" text NOT NULL, "name" varchar(1024), "path" varchar(2048), "type" varchar(128), "size" bigint, "hash" varchar(128) NOT NULL, "status" varchar(16) NOT NULL)`,
            `CREATE INDEX "idx_resource_user_id" ON "resource" ("user_id")`,
            `CREATE INDEX "idx_resource_hash" ON "resource" ("hash")`,

            `CREATE TABLE "daily_count" (${baseColumns}, "date" varchar(16) NOT NULL, "raw_date" ${nullableDateColumn}, "article_count" integer NOT NULL DEFAULT (0), "resource_count" integer NOT NULL DEFAULT (0), "webhook_log_count" integer NOT NULL DEFAULT (0), "feed_count" integer NOT NULL DEFAULT (0), "category_count" integer NOT NULL DEFAULT (0), "hook_count" integer NOT NULL DEFAULT (0), "custom_query_count" integer NOT NULL DEFAULT (0), "proxy_config_count" integer NOT NULL DEFAULT (0), "user_count" integer NOT NULL DEFAULT (0))`,
            `CREATE INDEX "idx_daily_count_date" ON "daily_count" ("date")`,
            `CREATE INDEX "idx_daily_count_raw_date" ON "daily_count" ("raw_date")`,

            `CREATE TABLE "feed_hooks" ("hook_id" varchar(255) NOT NULL, "feed_id" varchar(255) NOT NULL, CONSTRAINT "PK_feed_hooks" PRIMARY KEY ("hook_id", "feed_id"), CONSTRAINT "FK_feed_hooks_hook" FOREIGN KEY ("hook_id") REFERENCES "hook" ("id") ON DELETE CASCADE ON UPDATE NO ACTION, CONSTRAINT "FK_feed_hooks_feed" FOREIGN KEY ("feed_id") REFERENCES "feed" ("id") ON DELETE CASCADE ON UPDATE NO ACTION)`,
            `CREATE INDEX "idx_feed_hooks_feed_id" ON "feed_hooks" ("feed_id")`,

            `CREATE TABLE "category_custom_queries" ("custom_query_id" varchar(255) NOT NULL, "category_id" varchar(255) NOT NULL, CONSTRAINT "PK_category_custom_queries" PRIMARY KEY ("custom_query_id", "category_id"), CONSTRAINT "FK_category_custom_queries_category" FOREIGN KEY ("category_id") REFERENCES "category" ("id") ON DELETE CASCADE ON UPDATE NO ACTION, CONSTRAINT "FK_category_custom_queries_custom_query" FOREIGN KEY ("custom_query_id") REFERENCES "custom_query" ("id") ON DELETE CASCADE ON UPDATE NO ACTION)`,
            `CREATE INDEX "idx_category_custom_queries_category_id" ON "category_custom_queries" ("category_id")`,

            `CREATE TABLE "feed_custom_queries" ("custom_query_id" varchar(255) NOT NULL, "feed_id" varchar(255) NOT NULL, CONSTRAINT "PK_feed_custom_queries" PRIMARY KEY ("custom_query_id", "feed_id"), CONSTRAINT "FK_feed_custom_queries_feed" FOREIGN KEY ("feed_id") REFERENCES "feed" ("id") ON DELETE CASCADE ON UPDATE NO ACTION, CONSTRAINT "FK_feed_custom_queries_custom_query" FOREIGN KEY ("custom_query_id") REFERENCES "custom_query" ("id") ON DELETE CASCADE ON UPDATE NO ACTION)`,
            `CREATE INDEX "idx_feed_custom_queries_feed_id" ON "feed_custom_queries" ("feed_id")`,

            `CREATE TABLE "hook_log_articles" ("hook_log_id" varchar(255) NOT NULL, "article_id" varchar(255) NOT NULL, CONSTRAINT "PK_hook_log_articles" PRIMARY KEY ("hook_log_id", "article_id"), CONSTRAINT "FK_hook_log_articles_hook_log" FOREIGN KEY ("hook_log_id") REFERENCES "hook_log" ("id") ON DELETE CASCADE ON UPDATE NO ACTION, CONSTRAINT "FK_hook_log_articles_article" FOREIGN KEY ("article_id") REFERENCES "article" ("id") ON DELETE CASCADE ON UPDATE NO ACTION)`,
            `CREATE INDEX "idx_hook_log_articles_article_id" ON "hook_log_articles" ("article_id")`,
        ]
    }

    public async up(queryRunner: QueryRunner): Promise<void> {
        const isSqlite = queryRunner.dataSource.options.type === 'better-sqlite3'
        const isMysql = queryRunner.dataSource.options.type === 'mysql'
        const queries = this.buildUpQueries(isSqlite)
        for (const rawSql of queries) {
            let sql = rawSql
            if (isMysql) {
                sql = sql.replaceAll('"', '`').replaceAll('DEFAULT (false)', 'DEFAULT 0').replaceAll('DEFAULT (true)', 'DEFAULT 1')
            }
            await queryRunner.query(sql)
        }
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        const tables = [
            'hook_log_articles',
            'feed_custom_queries',
            'category_custom_queries',
            'feed_hooks',
            'daily_count',
            'resource',
            'custom_query',
            'hook_log',
            'hook',
        ]
        const isMysql = queryRunner.dataSource.options.type === 'mysql'
        for (const table of tables) {
            await queryRunner.query(isMysql ? `DROP TABLE IF EXISTS \`${table}\`` : `DROP TABLE IF EXISTS "${table}"`)
        }
    }
}
