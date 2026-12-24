import type { MigrationInterface, QueryRunner } from 'typeorm'

export class InitialSchema1786791415173 implements MigrationInterface {
    name = 'InitialSchema1786791415173'

    public async up(queryRunner: QueryRunner): Promise<void> {
        if (queryRunner.dataSource.options.type === 'mysql') {
            await this.upMysql(queryRunner)
            return
        }
        if (queryRunner.dataSource.options.type === 'better-sqlite3') {
            await queryRunner.query(`CREATE TABLE "user" ("id" varchar(255) PRIMARY KEY NOT NULL, "created_at" datetime NOT NULL DEFAULT (CURRENT_TIMESTAMP), "updated_at" datetime NOT NULL DEFAULT (CURRENT_TIMESTAMP), "email" varchar(255) NOT NULL, "password" varchar(255), "name" varchar(255), "role" varchar(255) NOT NULL DEFAULT ('user'), "email_verified" boolean NOT NULL DEFAULT (0), "image" text, CONSTRAINT "UQ_e12875dfb3b1d92d7d7c5377e22" UNIQUE ("email"))`)
        } else {
            await queryRunner.query(`CREATE TABLE "user" ("id" varchar(255) PRIMARY KEY NOT NULL, "created_at" timestamp NOT NULL DEFAULT (now()), "updated_at" timestamp NOT NULL DEFAULT (now()), "email" varchar(255) NOT NULL, "password" varchar(255), "name" varchar(255), "role" varchar(255) NOT NULL DEFAULT ('user'), "email_verified" boolean NOT NULL DEFAULT (false), "image" text, CONSTRAINT "UQ_e12875dfb3b1d92d7d7c5377e22" UNIQUE ("email"))`)
        }
        if (queryRunner.dataSource.options.type === 'better-sqlite3') {
            await queryRunner.query(`CREATE TABLE "session" ("id" varchar(255) PRIMARY KEY NOT NULL, "created_at" datetime NOT NULL DEFAULT (CURRENT_TIMESTAMP), "updated_at" datetime NOT NULL DEFAULT (CURRENT_TIMESTAMP), "expires_at" datetime NOT NULL, "token" varchar(255) NOT NULL, "ip_address" varchar(255), "user_agent" text, "user_id" varchar(255) NOT NULL, CONSTRAINT "UQ_232f8e85d7633bd6ddfad421696" UNIQUE ("token"))`)
        } else {
            await queryRunner.query(`CREATE TABLE "session" ("id" varchar(255) PRIMARY KEY NOT NULL, "created_at" timestamp NOT NULL DEFAULT (now()), "updated_at" timestamp NOT NULL DEFAULT (now()), "expires_at" timestamp NOT NULL, "token" varchar(255) NOT NULL, "ip_address" varchar(255), "user_agent" text, "user_id" varchar(255) NOT NULL, CONSTRAINT "UQ_232f8e85d7633bd6ddfad421696" UNIQUE ("token"))`)
        }
        await queryRunner.query(`CREATE INDEX "idx_session_user_id" ON "session" ("user_id") `)
        if (queryRunner.dataSource.options.type === 'better-sqlite3') {
            await queryRunner.query(`CREATE TABLE "account" ("id" varchar(255) PRIMARY KEY NOT NULL, "created_at" datetime NOT NULL DEFAULT (CURRENT_TIMESTAMP), "updated_at" datetime NOT NULL DEFAULT (CURRENT_TIMESTAMP), "account_id" varchar(255) NOT NULL, "provider_id" varchar(255) NOT NULL, "user_id" varchar(255) NOT NULL, "access_token" text, "refresh_token" text, "id_token" text, "access_token_expires_at" datetime, "refresh_token_expires_at" datetime, "scope" text, "password" text)`)
        } else {
            await queryRunner.query(`CREATE TABLE "account" ("id" varchar(255) PRIMARY KEY NOT NULL, "created_at" timestamp NOT NULL DEFAULT (now()), "updated_at" timestamp NOT NULL DEFAULT (now()), "account_id" varchar(255) NOT NULL, "provider_id" varchar(255) NOT NULL, "user_id" varchar(255) NOT NULL, "access_token" text, "refresh_token" text, "id_token" text, "access_token_expires_at" timestamp, "refresh_token_expires_at" timestamp, "scope" text, "password" text)`)
        }
        await queryRunner.query(`CREATE INDEX "idx_account_user_id" ON "account" ("user_id") `)
        if (queryRunner.dataSource.options.type === 'better-sqlite3') {
            await queryRunner.query(`CREATE TABLE "category" ("id" varchar(255) PRIMARY KEY NOT NULL, "created_at" datetime NOT NULL DEFAULT (CURRENT_TIMESTAMP), "updated_at" datetime NOT NULL DEFAULT (CURRENT_TIMESTAMP), "user_id" varchar(255) NOT NULL, "name" varchar(256) NOT NULL, "description" text)`)
        } else {
            await queryRunner.query(`CREATE TABLE "category" ("id" varchar(255) PRIMARY KEY NOT NULL, "created_at" timestamp NOT NULL DEFAULT (now()), "updated_at" timestamp NOT NULL DEFAULT (now()), "user_id" varchar(255) NOT NULL, "name" varchar(256) NOT NULL, "description" text)`)
        }
        await queryRunner.query(`CREATE INDEX "IDX_23c05c292c439d77b0de816b50" ON "category" ("name") `)
        await queryRunner.query(`CREATE INDEX "idx_category_user_id" ON "category" ("user_id") `)
        if (queryRunner.dataSource.options.type === 'better-sqlite3') {
            await queryRunner.query(`CREATE TABLE "feed" ("id" varchar(255) PRIMARY KEY NOT NULL, "created_at" datetime NOT NULL DEFAULT (CURRENT_TIMESTAMP), "updated_at" datetime NOT NULL DEFAULT (CURRENT_TIMESTAMP), "user_id" varchar(255) NOT NULL, "url" varchar(2048) NOT NULL, "title" varchar(256) NOT NULL, "description" text, "image_url" varchar(2048), "cron" varchar(256) NOT NULL DEFAULT ('EVERY_10_MINUTES'), "is_enabled" boolean NOT NULL DEFAULT (1), "category_id" varchar(255), "is_full_text" boolean NOT NULL DEFAULT (0), "proxy_config_id" varchar(255), "max_retries" integer NOT NULL DEFAULT (0), "last_fetched_at" datetime, "last_error_at" datetime, "last_error_message" text)`)
        } else {
            await queryRunner.query(`CREATE TABLE "feed" ("id" varchar(255) PRIMARY KEY NOT NULL, "created_at" timestamp NOT NULL DEFAULT (now()), "updated_at" timestamp NOT NULL DEFAULT (now()), "user_id" varchar(255) NOT NULL, "url" varchar(2048) NOT NULL, "title" varchar(256) NOT NULL, "description" text, "image_url" varchar(2048), "cron" varchar(256) NOT NULL DEFAULT ('EVERY_10_MINUTES'), "is_enabled" boolean NOT NULL DEFAULT (true), "category_id" varchar(255), "is_full_text" boolean NOT NULL DEFAULT (false), "proxy_config_id" varchar(255), "max_retries" integer NOT NULL DEFAULT (0), "last_fetched_at" timestamp, "last_error_at" timestamp, "last_error_message" text)`)
        }
        await queryRunner.query(`CREATE INDEX "IDX_8b50ee8dd27f84bebd722d64a7" ON "feed" ("url") `)
        await queryRunner.query(`CREATE INDEX "IDX_7d93e66e624232af470d2f7bb3" ON "feed" ("title") `)
        await queryRunner.query(`CREATE INDEX "idx_feed_user_id" ON "feed" ("user_id") `)
        if (queryRunner.dataSource.options.type === 'better-sqlite3') {
            await queryRunner.query(`CREATE TABLE "article" ("id" varchar(255) PRIMARY KEY NOT NULL, "created_at" datetime NOT NULL DEFAULT (CURRENT_TIMESTAMP), "updated_at" datetime NOT NULL DEFAULT (CURRENT_TIMESTAMP), "user_id" varchar(255) NOT NULL, "feed_id" varchar(255), "guid" varchar(2048) NOT NULL, "link" varchar(2048), "title" varchar(256), "content" text, "content_snippet" text, "summary" varchar(1024), "ai_summary" text, "pub_date" datetime, "author" varchar(128), "categories" json, "enclosure_url" text, "enclosure_type" varchar(128), "enclosure_length" integer, "is_read" boolean NOT NULL DEFAULT (0))`)
        } else {
            await queryRunner.query(`CREATE TABLE "article" ("id" varchar(255) PRIMARY KEY NOT NULL, "created_at" timestamp NOT NULL DEFAULT (now()), "updated_at" timestamp NOT NULL DEFAULT (now()), "user_id" varchar(255) NOT NULL, "feed_id" varchar(255), "guid" varchar(2048) NOT NULL, "link" varchar(2048), "title" varchar(256), "content" text, "content_snippet" text, "summary" varchar(1024), "ai_summary" text, "pub_date" timestamp, "author" varchar(128), "categories" json, "enclosure_url" text, "enclosure_type" varchar(128), "enclosure_length" integer, "is_read" boolean NOT NULL DEFAULT (false))`)
        }
        await queryRunner.query(`CREATE INDEX "idx_article_user_id" ON "article" ("user_id") `)
        await queryRunner.query(`CREATE INDEX "idx_article_guid" ON "article" ("guid") `)
        await queryRunner.query(`CREATE INDEX "idx_article_feed_pubdate" ON "article" ("feed_id", "pub_date") `)
        if (queryRunner.dataSource.options.type === 'better-sqlite3') {
            await queryRunner.query(`CREATE TABLE "proxy_config" ("id" varchar(255) PRIMARY KEY NOT NULL, "created_at" datetime NOT NULL DEFAULT (CURRENT_TIMESTAMP), "updated_at" datetime NOT NULL DEFAULT (CURRENT_TIMESTAMP), "user_id" varchar(255) NOT NULL, "name" varchar(256) NOT NULL, "url" varchar(2048) NOT NULL)`)
        } else {
            await queryRunner.query(`CREATE TABLE "proxy_config" ("id" varchar(255) PRIMARY KEY NOT NULL, "created_at" timestamp NOT NULL DEFAULT (now()), "updated_at" timestamp NOT NULL DEFAULT (now()), "user_id" varchar(255) NOT NULL, "name" varchar(256) NOT NULL, "url" varchar(2048) NOT NULL)`)
        }
        await queryRunner.query(`CREATE INDEX "IDX_d6456d1c158d983c0aa7115a3e" ON "proxy_config" ("name") `)
        await queryRunner.query(`CREATE INDEX "idx_proxy_config_user_id" ON "proxy_config" ("user_id") `)
        await queryRunner.query(`DROP INDEX "idx_session_user_id"`)
        if (queryRunner.dataSource.options.type === 'better-sqlite3') {
            await queryRunner.query(`CREATE TABLE "temporary_session" ("id" varchar(255) PRIMARY KEY NOT NULL, "created_at" datetime NOT NULL DEFAULT (CURRENT_TIMESTAMP), "updated_at" datetime NOT NULL DEFAULT (CURRENT_TIMESTAMP), "expires_at" datetime NOT NULL, "token" varchar(255) NOT NULL, "ip_address" varchar(255), "user_agent" text, "user_id" varchar(255) NOT NULL, CONSTRAINT "UQ_232f8e85d7633bd6ddfad421696" UNIQUE ("token"), CONSTRAINT "FK_30e98e8746699fb9af235410aff" FOREIGN KEY ("user_id") REFERENCES "user" ("id") ON DELETE CASCADE ON UPDATE NO ACTION)`)
        } else {
            await queryRunner.query(`CREATE TABLE "temporary_session" ("id" varchar(255) PRIMARY KEY NOT NULL, "created_at" timestamp NOT NULL DEFAULT (now()), "updated_at" timestamp NOT NULL DEFAULT (now()), "expires_at" timestamp NOT NULL, "token" varchar(255) NOT NULL, "ip_address" varchar(255), "user_agent" text, "user_id" varchar(255) NOT NULL, CONSTRAINT "UQ_TMP_232f8e85d7633bd6ddfad421696" UNIQUE ("token"), CONSTRAINT "FK_30e98e8746699fb9af235410aff" FOREIGN KEY ("user_id") REFERENCES "user" ("id") ON DELETE CASCADE ON UPDATE NO ACTION)`)
        }
        await queryRunner.query(`INSERT INTO "temporary_session"("id", "created_at", "updated_at", "expires_at", "token", "ip_address", "user_agent", "user_id") SELECT "id", "created_at", "updated_at", "expires_at", "token", "ip_address", "user_agent", "user_id" FROM "session"`)
        await queryRunner.query(`DROP TABLE "session"`)
        await queryRunner.query(`ALTER TABLE "temporary_session" RENAME TO "session"`)
        await queryRunner.query(`CREATE INDEX "idx_session_user_id" ON "session" ("user_id") `)
        await queryRunner.query(`DROP INDEX "idx_account_user_id"`)
        if (queryRunner.dataSource.options.type === 'better-sqlite3') {
            await queryRunner.query(`CREATE TABLE "temporary_account" ("id" varchar(255) PRIMARY KEY NOT NULL, "created_at" datetime NOT NULL DEFAULT (CURRENT_TIMESTAMP), "updated_at" datetime NOT NULL DEFAULT (CURRENT_TIMESTAMP), "account_id" varchar(255) NOT NULL, "provider_id" varchar(255) NOT NULL, "user_id" varchar(255) NOT NULL, "access_token" text, "refresh_token" text, "id_token" text, "access_token_expires_at" datetime, "refresh_token_expires_at" datetime, "scope" text, "password" text, CONSTRAINT "FK_efef1e5fdbe318a379c06678c51" FOREIGN KEY ("user_id") REFERENCES "user" ("id") ON DELETE CASCADE ON UPDATE NO ACTION)`)
        } else {
            await queryRunner.query(`CREATE TABLE "temporary_account" ("id" varchar(255) PRIMARY KEY NOT NULL, "created_at" timestamp NOT NULL DEFAULT (now()), "updated_at" timestamp NOT NULL DEFAULT (now()), "account_id" varchar(255) NOT NULL, "provider_id" varchar(255) NOT NULL, "user_id" varchar(255) NOT NULL, "access_token" text, "refresh_token" text, "id_token" text, "access_token_expires_at" timestamp, "refresh_token_expires_at" timestamp, "scope" text, "password" text, CONSTRAINT "FK_efef1e5fdbe318a379c06678c51" FOREIGN KEY ("user_id") REFERENCES "user" ("id") ON DELETE CASCADE ON UPDATE NO ACTION)`)
        }
        await queryRunner.query(`INSERT INTO "temporary_account"("id", "created_at", "updated_at", "account_id", "provider_id", "user_id", "access_token", "refresh_token", "id_token", "access_token_expires_at", "refresh_token_expires_at", "scope", "password") SELECT "id", "created_at", "updated_at", "account_id", "provider_id", "user_id", "access_token", "refresh_token", "id_token", "access_token_expires_at", "refresh_token_expires_at", "scope", "password" FROM "account"`)
        await queryRunner.query(`DROP TABLE "account"`)
        await queryRunner.query(`ALTER TABLE "temporary_account" RENAME TO "account"`)
        await queryRunner.query(`CREATE INDEX "idx_account_user_id" ON "account" ("user_id") `)
        await queryRunner.query(`DROP INDEX "IDX_8b50ee8dd27f84bebd722d64a7"`)
        await queryRunner.query(`DROP INDEX "IDX_7d93e66e624232af470d2f7bb3"`)
        await queryRunner.query(`DROP INDEX "idx_feed_user_id"`)
        if (queryRunner.dataSource.options.type === 'better-sqlite3') {
            await queryRunner.query(`CREATE TABLE "temporary_feed" ("id" varchar(255) PRIMARY KEY NOT NULL, "created_at" datetime NOT NULL DEFAULT (CURRENT_TIMESTAMP), "updated_at" datetime NOT NULL DEFAULT (CURRENT_TIMESTAMP), "user_id" varchar(255) NOT NULL, "url" varchar(2048) NOT NULL, "title" varchar(256) NOT NULL, "description" text, "image_url" varchar(2048), "cron" varchar(256) NOT NULL DEFAULT ('EVERY_10_MINUTES'), "is_enabled" boolean NOT NULL DEFAULT (1), "category_id" varchar(255), "is_full_text" boolean NOT NULL DEFAULT (0), "proxy_config_id" varchar(255), "max_retries" integer NOT NULL DEFAULT (0), "last_fetched_at" datetime, "last_error_at" datetime, "last_error_message" text, CONSTRAINT "FK_f195fa89dd2455dca658463082a" FOREIGN KEY ("category_id") REFERENCES "category" ("id") ON DELETE SET NULL ON UPDATE NO ACTION, CONSTRAINT "FK_7ce427788f77d2dafa27bfcda9b" FOREIGN KEY ("proxy_config_id") REFERENCES "proxy_config" ("id") ON DELETE SET NULL ON UPDATE NO ACTION)`)
        } else {
            await queryRunner.query(`CREATE TABLE "temporary_feed" ("id" varchar(255) PRIMARY KEY NOT NULL, "created_at" timestamp NOT NULL DEFAULT (now()), "updated_at" timestamp NOT NULL DEFAULT (now()), "user_id" varchar(255) NOT NULL, "url" varchar(2048) NOT NULL, "title" varchar(256) NOT NULL, "description" text, "image_url" varchar(2048), "cron" varchar(256) NOT NULL DEFAULT ('EVERY_10_MINUTES'), "is_enabled" boolean NOT NULL DEFAULT (true), "category_id" varchar(255), "is_full_text" boolean NOT NULL DEFAULT (false), "proxy_config_id" varchar(255), "max_retries" integer NOT NULL DEFAULT (0), "last_fetched_at" timestamp, "last_error_at" timestamp, "last_error_message" text, CONSTRAINT "FK_f195fa89dd2455dca658463082a" FOREIGN KEY ("category_id") REFERENCES "category" ("id") ON DELETE SET NULL ON UPDATE NO ACTION, CONSTRAINT "FK_7ce427788f77d2dafa27bfcda9b" FOREIGN KEY ("proxy_config_id") REFERENCES "proxy_config" ("id") ON DELETE SET NULL ON UPDATE NO ACTION)`)
        }
        await queryRunner.query(`INSERT INTO "temporary_feed"("id", "created_at", "updated_at", "user_id", "url", "title", "description", "image_url", "cron", "is_enabled", "category_id", "is_full_text", "proxy_config_id", "max_retries", "last_fetched_at", "last_error_at", "last_error_message") SELECT "id", "created_at", "updated_at", "user_id", "url", "title", "description", "image_url", "cron", "is_enabled", "category_id", "is_full_text", "proxy_config_id", "max_retries", "last_fetched_at", "last_error_at", "last_error_message" FROM "feed"`)
        await queryRunner.query(`DROP TABLE "feed"`)
        await queryRunner.query(`ALTER TABLE "temporary_feed" RENAME TO "feed"`)
        await queryRunner.query(`CREATE INDEX "IDX_8b50ee8dd27f84bebd722d64a7" ON "feed" ("url") `)
        await queryRunner.query(`CREATE INDEX "IDX_7d93e66e624232af470d2f7bb3" ON "feed" ("title") `)
        await queryRunner.query(`CREATE INDEX "idx_feed_user_id" ON "feed" ("user_id") `)
        await queryRunner.query(`DROP INDEX "idx_article_user_id"`)
        await queryRunner.query(`DROP INDEX "idx_article_guid"`)
        await queryRunner.query(`DROP INDEX "idx_article_feed_pubdate"`)
        if (queryRunner.dataSource.options.type === 'better-sqlite3') {
            await queryRunner.query(`CREATE TABLE "temporary_article" ("id" varchar(255) PRIMARY KEY NOT NULL, "created_at" datetime NOT NULL DEFAULT (CURRENT_TIMESTAMP), "updated_at" datetime NOT NULL DEFAULT (CURRENT_TIMESTAMP), "user_id" varchar(255) NOT NULL, "feed_id" varchar(255), "guid" varchar(2048) NOT NULL, "link" varchar(2048), "title" varchar(256), "content" text, "content_snippet" text, "summary" varchar(1024), "ai_summary" text, "pub_date" datetime, "author" varchar(128), "categories" json, "enclosure_url" text, "enclosure_type" varchar(128), "enclosure_length" integer, "is_read" boolean NOT NULL DEFAULT (0), CONSTRAINT "FK_988b864195a9b855075c8356f53" FOREIGN KEY ("feed_id") REFERENCES "feed" ("id") ON DELETE CASCADE ON UPDATE NO ACTION)`)
        } else {
            await queryRunner.query(`CREATE TABLE "temporary_article" ("id" varchar(255) PRIMARY KEY NOT NULL, "created_at" timestamp NOT NULL DEFAULT (now()), "updated_at" timestamp NOT NULL DEFAULT (now()), "user_id" varchar(255) NOT NULL, "feed_id" varchar(255), "guid" varchar(2048) NOT NULL, "link" varchar(2048), "title" varchar(256), "content" text, "content_snippet" text, "summary" varchar(1024), "ai_summary" text, "pub_date" timestamp, "author" varchar(128), "categories" json, "enclosure_url" text, "enclosure_type" varchar(128), "enclosure_length" integer, "is_read" boolean NOT NULL DEFAULT (false), CONSTRAINT "FK_988b864195a9b855075c8356f53" FOREIGN KEY ("feed_id") REFERENCES "feed" ("id") ON DELETE CASCADE ON UPDATE NO ACTION)`)
        }
        await queryRunner.query(`INSERT INTO "temporary_article"("id", "created_at", "updated_at", "user_id", "feed_id", "guid", "link", "title", "content", "content_snippet", "summary", "ai_summary", "pub_date", "author", "categories", "enclosure_url", "enclosure_type", "enclosure_length", "is_read") SELECT "id", "created_at", "updated_at", "user_id", "feed_id", "guid", "link", "title", "content", "content_snippet", "summary", "ai_summary", "pub_date", "author", "categories", "enclosure_url", "enclosure_type", "enclosure_length", "is_read" FROM "article"`)
        await queryRunner.query(`DROP TABLE "article"`)
        await queryRunner.query(`ALTER TABLE "temporary_article" RENAME TO "article"`)
        await queryRunner.query(`CREATE INDEX "idx_article_user_id" ON "article" ("user_id") `)
        await queryRunner.query(`CREATE INDEX "idx_article_guid" ON "article" ("guid") `)
        await queryRunner.query(`CREATE INDEX "idx_article_feed_pubdate" ON "article" ("feed_id", "pub_date") `)
    }


    private async upMysql(queryRunner: QueryRunner): Promise<void> {
        const queries = [
            'CREATE TABLE `user` (`id` varchar(255) PRIMARY KEY NOT NULL, `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP, `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP, `email` varchar(255) NOT NULL, `password` varchar(255), `name` varchar(255), `role` varchar(255) NOT NULL DEFAULT (\'user\'), `email_verified` boolean NOT NULL DEFAULT 0, `image` text, CONSTRAINT `UQ_e12875dfb3b1d92d7d7c5377e22` UNIQUE (`email`))',
            'CREATE TABLE `session` (`id` varchar(255) PRIMARY KEY NOT NULL, `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP, `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP, `expires_at` datetime NOT NULL, `token` varchar(255) NOT NULL, `ip_address` varchar(255), `user_agent` text, `user_id` varchar(255) NOT NULL, CONSTRAINT `UQ_232f8e85d7633bd6ddfad421696` UNIQUE (`token`), CONSTRAINT `FK_30e98e8746699fb9af235410aff` FOREIGN KEY (`user_id`) REFERENCES `user` (`id`) ON DELETE CASCADE ON UPDATE NO ACTION)',
            'CREATE INDEX `idx_session_user_id` ON `session` (`user_id`)',
            'CREATE TABLE `account` (`id` varchar(255) PRIMARY KEY NOT NULL, `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP, `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP, `account_id` varchar(255) NOT NULL, `provider_id` varchar(255) NOT NULL, `user_id` varchar(255) NOT NULL, `access_token` text, `refresh_token` text, `id_token` text, `access_token_expires_at` datetime, `refresh_token_expires_at` datetime, `scope` text, `password` text, CONSTRAINT `FK_efef1e5fdbe318a379c06678c51` FOREIGN KEY (`user_id`) REFERENCES `user` (`id`) ON DELETE CASCADE ON UPDATE NO ACTION)',
            'CREATE INDEX `idx_account_user_id` ON `account` (`user_id`)',
            'CREATE TABLE `category` (`id` varchar(255) PRIMARY KEY NOT NULL, `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP, `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP, `user_id` varchar(255) NOT NULL, `name` varchar(256) NOT NULL, `description` text)',
            'CREATE INDEX `IDX_23c05c292c439d77b0de816b50` ON `category` (`name`)',
            'CREATE INDEX `idx_category_user_id` ON `category` (`user_id`)',
            'CREATE TABLE `proxy_config` (`id` varchar(255) PRIMARY KEY NOT NULL, `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP, `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP, `user_id` varchar(255) NOT NULL, `name` varchar(256) NOT NULL, `url` varchar(2048) NOT NULL)',
            'CREATE INDEX `IDX_d6456d1c158d983c0aa7115a3e` ON `proxy_config` (`name`)',
            'CREATE INDEX `idx_proxy_config_user_id` ON `proxy_config` (`user_id`)',
            'CREATE TABLE `feed` (`id` varchar(255) PRIMARY KEY NOT NULL, `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP, `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP, `user_id` varchar(255) NOT NULL, `url` varchar(2048) NOT NULL, `title` varchar(256) NOT NULL, `description` text, `image_url` varchar(2048), `cron` varchar(256) NOT NULL DEFAULT (\'EVERY_10_MINUTES\'), `is_enabled` boolean NOT NULL DEFAULT 1, `category_id` varchar(255), `is_full_text` boolean NOT NULL DEFAULT 0, `proxy_config_id` varchar(255), `max_retries` integer NOT NULL DEFAULT 0, `last_fetched_at` datetime, `last_error_at` datetime, `last_error_message` text, CONSTRAINT `FK_f195fa89dd2455dca658463082a` FOREIGN KEY (`category_id`) REFERENCES `category` (`id`) ON DELETE SET NULL ON UPDATE NO ACTION, CONSTRAINT `FK_7ce427788f77d2dafa27bfcda9b` FOREIGN KEY (`proxy_config_id`) REFERENCES `proxy_config` (`id`) ON DELETE SET NULL ON UPDATE NO ACTION)',
            'CREATE INDEX `IDX_8b50ee8dd27f84bebd722d64a7` ON `feed` (`url`(512))',
            'CREATE INDEX `IDX_7d93e66e624232af470d2f7bb3` ON `feed` (`title`)',
            'CREATE INDEX `idx_feed_user_id` ON `feed` (`user_id`)',
            'CREATE TABLE `article` (`id` varchar(255) PRIMARY KEY NOT NULL, `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP, `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP, `user_id` varchar(255) NOT NULL, `feed_id` varchar(255), `guid` varchar(2048) NOT NULL, `link` varchar(2048), `title` varchar(256), `content` text, `content_snippet` text, `summary` varchar(1024), `ai_summary` text, `pub_date` datetime, `author` varchar(128), `categories` json, `enclosure_url` text, `enclosure_type` varchar(128), `enclosure_length` integer, `is_read` boolean NOT NULL DEFAULT 0, CONSTRAINT `FK_988b864195a9b855075c8356f53` FOREIGN KEY (`feed_id`) REFERENCES `feed` (`id`) ON DELETE CASCADE ON UPDATE NO ACTION)',
            'CREATE INDEX `idx_article_user_id` ON `article` (`user_id`)',
            'CREATE INDEX `idx_article_guid` ON `article` (`guid`(512))',
            'CREATE INDEX `idx_article_feed_pubdate` ON `article` (`feed_id`, `pub_date`)',
        ]
        for (const sql of queries) {
            await queryRunner.query(sql)
        }
    }

    private async downMysql(queryRunner: QueryRunner): Promise<void> {
        const tables = ['article', 'feed', 'proxy_config', 'category', 'account', 'session', 'user']
        for (const table of tables) {
            await queryRunner.query(`DROP TABLE IF EXISTS \`${table}\``)
        }
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        if (queryRunner.dataSource.options.type === 'mysql') {
            await this.downMysql(queryRunner)
            return
        }
        await queryRunner.query(`DROP INDEX "idx_article_feed_pubdate"`)
        await queryRunner.query(`DROP INDEX "idx_article_guid"`)
        await queryRunner.query(`DROP INDEX "idx_article_user_id"`)
        await queryRunner.query(`ALTER TABLE "article" RENAME TO "temporary_article"`)
        if (queryRunner.dataSource.options.type === 'better-sqlite3') {
            await queryRunner.query(`CREATE TABLE "article" ("id" varchar(255) PRIMARY KEY NOT NULL, "created_at" datetime NOT NULL DEFAULT (CURRENT_TIMESTAMP), "updated_at" datetime NOT NULL DEFAULT (CURRENT_TIMESTAMP), "user_id" varchar(255) NOT NULL, "feed_id" varchar(255), "guid" varchar(2048) NOT NULL, "link" varchar(2048), "title" varchar(256), "content" text, "content_snippet" text, "summary" varchar(1024), "ai_summary" text, "pub_date" datetime, "author" varchar(128), "categories" json, "enclosure_url" text, "enclosure_type" varchar(128), "enclosure_length" integer, "is_read" boolean NOT NULL DEFAULT (0))`)
        } else {
            await queryRunner.query(`CREATE TABLE "article" ("id" varchar(255) PRIMARY KEY NOT NULL, "created_at" timestamp NOT NULL DEFAULT (now()), "updated_at" timestamp NOT NULL DEFAULT (now()), "user_id" varchar(255) NOT NULL, "feed_id" varchar(255), "guid" varchar(2048) NOT NULL, "link" varchar(2048), "title" varchar(256), "content" text, "content_snippet" text, "summary" varchar(1024), "ai_summary" text, "pub_date" timestamp, "author" varchar(128), "categories" json, "enclosure_url" text, "enclosure_type" varchar(128), "enclosure_length" integer, "is_read" boolean NOT NULL DEFAULT (false))`)
        }
        await queryRunner.query(`INSERT INTO "article"("id", "created_at", "updated_at", "user_id", "feed_id", "guid", "link", "title", "content", "content_snippet", "summary", "ai_summary", "pub_date", "author", "categories", "enclosure_url", "enclosure_type", "enclosure_length", "is_read") SELECT "id", "created_at", "updated_at", "user_id", "feed_id", "guid", "link", "title", "content", "content_snippet", "summary", "ai_summary", "pub_date", "author", "categories", "enclosure_url", "enclosure_type", "enclosure_length", "is_read" FROM "temporary_article"`)
        await queryRunner.query(`DROP TABLE "temporary_article"`)
        await queryRunner.query(`CREATE INDEX "idx_article_feed_pubdate" ON "article" ("feed_id", "pub_date") `)
        await queryRunner.query(`CREATE INDEX "idx_article_guid" ON "article" ("guid") `)
        await queryRunner.query(`CREATE INDEX "idx_article_user_id" ON "article" ("user_id") `)
        await queryRunner.query(`DROP INDEX "idx_feed_user_id"`)
        await queryRunner.query(`DROP INDEX "IDX_7d93e66e624232af470d2f7bb3"`)
        await queryRunner.query(`DROP INDEX "IDX_8b50ee8dd27f84bebd722d64a7"`)
        await queryRunner.query(`ALTER TABLE "feed" RENAME TO "temporary_feed"`)
        if (queryRunner.dataSource.options.type === 'better-sqlite3') {
            await queryRunner.query(`CREATE TABLE "feed" ("id" varchar(255) PRIMARY KEY NOT NULL, "created_at" datetime NOT NULL DEFAULT (CURRENT_TIMESTAMP), "updated_at" datetime NOT NULL DEFAULT (CURRENT_TIMESTAMP), "user_id" varchar(255) NOT NULL, "url" varchar(2048) NOT NULL, "title" varchar(256) NOT NULL, "description" text, "image_url" varchar(2048), "cron" varchar(256) NOT NULL DEFAULT ('EVERY_10_MINUTES'), "is_enabled" boolean NOT NULL DEFAULT (1), "category_id" varchar(255), "is_full_text" boolean NOT NULL DEFAULT (0), "proxy_config_id" varchar(255), "max_retries" integer NOT NULL DEFAULT (0), "last_fetched_at" datetime, "last_error_at" datetime, "last_error_message" text)`)
        } else {
            await queryRunner.query(`CREATE TABLE "feed" ("id" varchar(255) PRIMARY KEY NOT NULL, "created_at" timestamp NOT NULL DEFAULT (now()), "updated_at" timestamp NOT NULL DEFAULT (now()), "user_id" varchar(255) NOT NULL, "url" varchar(2048) NOT NULL, "title" varchar(256) NOT NULL, "description" text, "image_url" varchar(2048), "cron" varchar(256) NOT NULL DEFAULT ('EVERY_10_MINUTES'), "is_enabled" boolean NOT NULL DEFAULT (true), "category_id" varchar(255), "is_full_text" boolean NOT NULL DEFAULT (false), "proxy_config_id" varchar(255), "max_retries" integer NOT NULL DEFAULT (0), "last_fetched_at" timestamp, "last_error_at" timestamp, "last_error_message" text)`)
        }
        await queryRunner.query(`INSERT INTO "feed"("id", "created_at", "updated_at", "user_id", "url", "title", "description", "image_url", "cron", "is_enabled", "category_id", "is_full_text", "proxy_config_id", "max_retries", "last_fetched_at", "last_error_at", "last_error_message") SELECT "id", "created_at", "updated_at", "user_id", "url", "title", "description", "image_url", "cron", "is_enabled", "category_id", "is_full_text", "proxy_config_id", "max_retries", "last_fetched_at", "last_error_at", "last_error_message" FROM "temporary_feed"`)
        await queryRunner.query(`DROP TABLE "temporary_feed"`)
        await queryRunner.query(`CREATE INDEX "idx_feed_user_id" ON "feed" ("user_id") `)
        await queryRunner.query(`CREATE INDEX "IDX_7d93e66e624232af470d2f7bb3" ON "feed" ("title") `)
        await queryRunner.query(`CREATE INDEX "IDX_8b50ee8dd27f84bebd722d64a7" ON "feed" ("url") `)
        await queryRunner.query(`DROP INDEX "idx_account_user_id"`)
        await queryRunner.query(`ALTER TABLE "account" RENAME TO "temporary_account"`)
        if (queryRunner.dataSource.options.type === 'better-sqlite3') {
            await queryRunner.query(`CREATE TABLE "account" ("id" varchar(255) PRIMARY KEY NOT NULL, "created_at" datetime NOT NULL DEFAULT (CURRENT_TIMESTAMP), "updated_at" datetime NOT NULL DEFAULT (CURRENT_TIMESTAMP), "account_id" varchar(255) NOT NULL, "provider_id" varchar(255) NOT NULL, "user_id" varchar(255) NOT NULL, "access_token" text, "refresh_token" text, "id_token" text, "access_token_expires_at" datetime, "refresh_token_expires_at" datetime, "scope" text, "password" text)`)
        } else {
            await queryRunner.query(`CREATE TABLE "account" ("id" varchar(255) PRIMARY KEY NOT NULL, "created_at" timestamp NOT NULL DEFAULT (now()), "updated_at" timestamp NOT NULL DEFAULT (now()), "account_id" varchar(255) NOT NULL, "provider_id" varchar(255) NOT NULL, "user_id" varchar(255) NOT NULL, "access_token" text, "refresh_token" text, "id_token" text, "access_token_expires_at" timestamp, "refresh_token_expires_at" timestamp, "scope" text, "password" text)`)
        }
        await queryRunner.query(`INSERT INTO "account"("id", "created_at", "updated_at", "account_id", "provider_id", "user_id", "access_token", "refresh_token", "id_token", "access_token_expires_at", "refresh_token_expires_at", "scope", "password") SELECT "id", "created_at", "updated_at", "account_id", "provider_id", "user_id", "access_token", "refresh_token", "id_token", "access_token_expires_at", "refresh_token_expires_at", "scope", "password" FROM "temporary_account"`)
        await queryRunner.query(`DROP TABLE "temporary_account"`)
        await queryRunner.query(`CREATE INDEX "idx_account_user_id" ON "account" ("user_id") `)
        await queryRunner.query(`DROP INDEX "idx_session_user_id"`)
        await queryRunner.query(`ALTER TABLE "session" RENAME TO "temporary_session"`)
        if (queryRunner.dataSource.options.type === 'better-sqlite3') {
            await queryRunner.query(`CREATE TABLE "session" ("id" varchar(255) PRIMARY KEY NOT NULL, "created_at" datetime NOT NULL DEFAULT (CURRENT_TIMESTAMP), "updated_at" datetime NOT NULL DEFAULT (CURRENT_TIMESTAMP), "expires_at" datetime NOT NULL, "token" varchar(255) NOT NULL, "ip_address" varchar(255), "user_agent" text, "user_id" varchar(255) NOT NULL, CONSTRAINT "UQ_232f8e85d7633bd6ddfad421696" UNIQUE ("token"))`)
        } else {
            await queryRunner.query(`CREATE TABLE "session" ("id" varchar(255) PRIMARY KEY NOT NULL, "created_at" timestamp NOT NULL DEFAULT (now()), "updated_at" timestamp NOT NULL DEFAULT (now()), "expires_at" timestamp NOT NULL, "token" varchar(255) NOT NULL, "ip_address" varchar(255), "user_agent" text, "user_id" varchar(255) NOT NULL, CONSTRAINT "UQ_232f8e85d7633bd6ddfad421696" UNIQUE ("token"))`)
        }
        await queryRunner.query(`INSERT INTO "session"("id", "created_at", "updated_at", "expires_at", "token", "ip_address", "user_agent", "user_id") SELECT "id", "created_at", "updated_at", "expires_at", "token", "ip_address", "user_agent", "user_id" FROM "temporary_session"`)
        await queryRunner.query(`DROP TABLE "temporary_session"`)
        await queryRunner.query(`CREATE INDEX "idx_session_user_id" ON "session" ("user_id") `)
        await queryRunner.query(`DROP INDEX "idx_proxy_config_user_id"`)
        await queryRunner.query(`DROP INDEX "IDX_d6456d1c158d983c0aa7115a3e"`)
        await queryRunner.query(`DROP TABLE "proxy_config"`)
        await queryRunner.query(`DROP INDEX "idx_article_feed_pubdate"`)
        await queryRunner.query(`DROP INDEX "idx_article_guid"`)
        await queryRunner.query(`DROP INDEX "idx_article_user_id"`)
        await queryRunner.query(`DROP TABLE "article"`)
        await queryRunner.query(`DROP INDEX "idx_feed_user_id"`)
        await queryRunner.query(`DROP INDEX "IDX_7d93e66e624232af470d2f7bb3"`)
        await queryRunner.query(`DROP INDEX "IDX_8b50ee8dd27f84bebd722d64a7"`)
        await queryRunner.query(`DROP TABLE "feed"`)
        await queryRunner.query(`DROP INDEX "idx_category_user_id"`)
        await queryRunner.query(`DROP INDEX "IDX_23c05c292c439d77b0de816b50"`)
        await queryRunner.query(`DROP TABLE "category"`)
        await queryRunner.query(`DROP INDEX "idx_account_user_id"`)
        await queryRunner.query(`DROP TABLE "account"`)
        await queryRunner.query(`DROP INDEX "idx_session_user_id"`)
        await queryRunner.query(`DROP TABLE "session"`)
        await queryRunner.query(`DROP TABLE "user"`)
    }

}
