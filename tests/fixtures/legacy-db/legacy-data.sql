-- 合成旧库测试数据（无真实用户/密钥；密码为占位 bcrypt 样式哈希，不用于登录）
INSERT INTO "user" ("id", "createdAt", "updatedAt", "username", "password", "email", "emailVerified", "avatar", "roles", "accessToken", "auth0Id") VALUES
  (1, '2024-01-01 08:00:00', '2024-01-02 08:00:00', 'admin', '$2b$10$legacyBcryptPlaceholderHash000000000000000000000000000000', 'admin@example.com', 1, 'https://example.com/avatar.png', 'admin,user', 'rss-impact:legacy-admin-token', NULL),
  (2, '2024-01-03 09:00:00', '2024-01-04 09:00:00', 'alice', '$2b$10$legacyBcryptPlaceholderHash111111111111111111111111111111', 'Alice@Example.com', 0, NULL, 'user', 'rss-impact:legacy-alice-token', 'auth0|alice'),
  (3, '2024-01-05 10:00:00', '2024-01-05 10:00:00', 'demo', '$2b$10$legacyBcryptPlaceholderHash222222222222222222222222222222', 'demo@example.com', 0, NULL, 'user,demo', NULL, NULL),
  (4, '2024-01-06 11:00:00', '2024-01-06 11:00:00', 'bob', '$2b$10$legacyBcryptPlaceholderHash333333333333333333333333333333', 'bob@example.com', 0, NULL, 'user', NULL, NULL);

INSERT INTO "category" ("id", "createdAt", "updatedAt", "userId", "name", "description") VALUES
  (10, '2024-02-01 08:00:00', '2024-02-01 08:00:00', 2, 'Tech', '技术'),
  (11, '2024-02-02 08:00:00', '2024-02-02 08:00:00', 2, 'Life', NULL),
  (12, '2024-02-03 08:00:00', '2024-02-03 08:00:00', 1, 'AdminCat', NULL),
  (13, '2024-02-04 08:00:00', '2024-02-04 08:00:00', 3, 'DemoCat', '属于被跳过的 demo 用户');

INSERT INTO "proxy_config" ("id", "createdAt", "updatedAt", "userId", "name", "url") VALUES
  (20, '2024-02-01 08:00:00', '2024-02-01 08:00:00', 2, 'Local Proxy', 'http://127.0.0.1:7890'),
  (21, '2024-02-01 08:00:00', '2024-02-01 08:00:00', 2, 'Credential Proxy', 'http://user:pass@proxy.example.com:8080');

INSERT INTO "feed" ("id", "createdAt", "updatedAt", "userId", "url", "title", "description", "imageUrl", "cron", "isEnabled", "categoryId", "isFullText", "proxyConfigId", "maxRetries") VALUES
  (30, '2024-03-01 08:00:00', '2024-03-02 08:00:00', 2, 'https://example.com/feed1.xml', 'Feed One', 'desc', 'https://example.com/icon.png', 'EVERY_30_MINUTES', 1, 10, 1, 20, 2),
  (31, '2024-03-03 08:00:00', '2024-03-03 08:00:00', 2, 'https://example.com/feed2.xml', 'Feed Two', NULL, NULL, 'UNKNOWN_CRON', 0, 999, 0, 21, 0),
  (32, '2024-03-04 08:00:00', '2024-03-04 08:00:00', 1, 'https://example.com/feed3.xml', 'Admin Feed', NULL, NULL, 'EVERY_10_MINUTES', 1, 12, 0, NULL, 1);

INSERT INTO "article" ("id", "createdAt", "updatedAt", "userId", "guid", "link", "title", "content", "pubDate", "author", "contentSnippet", "summary", "aiSummary", "categories", "enclosureUrl", "enclosureType", "enclosureLength", "feedId") VALUES
  (40, '2024-04-01 08:00:00', '2024-04-01 08:00:00', 2, 'guid-40', 'https://example.com/a/40', 'Article 40', '<p>content 40</p>', '2024-04-01 08:00:00', 'Alice', 'snippet 40', 'summary 40', 'ai summary 40', '["tag1","tag2"]', 'https://example.com/file.torrent', 'application/x-bittorrent', 1024, 30),
  (41, '2024-04-02 08:00:00', '2024-04-02 08:00:00', 2, 'guid-41', NULL, 'Article 41', 'content 41', NULL, NULL, NULL, NULL, NULL, 'not-json', NULL, NULL, NULL, 999),
  (42, '2024-04-03 08:00:00', '2024-04-03 08:00:00', 1, 'guid-42', 'https://example.com/a/42', 'Article 42', 'content 42', '2024-04-03 08:00:00', 'Admin', NULL, NULL, NULL, '[]', NULL, NULL, NULL, 32);

INSERT INTO "hook" ("id", "createdAt", "updatedAt", "userId", "name", "type", "config", "filter", "filterout", "isReversed", "proxyConfigId") VALUES
  (50, '2024-05-01 08:00:00', '2024-05-01 08:00:00', 2, 'Webhook Hook', 'webhook', '{"url":"https://example.com/hook","method":"POST","headers":{"Authorization":"Bearer legacy-secret","X-Keep":"yes"},"timeout":30}', '{}', '{}', 0, 20),
  (51, '2024-05-02 08:00:00', '2024-05-02 08:00:00', 2, 'Bad Type Hook', 'invalidType', '{}', '{}', '{}', 0, NULL),
  (52, '2024-05-03 08:00:00', '2024-05-03 08:00:00', 2, 'Bad Config Hook', 'notification', 'not-json', '{}', '{}', 0, NULL),
  (53, '2024-05-04 08:00:00', '2024-05-04 08:00:00', 1, 'Regular Hook', 'regular', '{"contentRegular":"foo","contentReplace":"bar"}', '{}', '{}', 1, NULL);

INSERT INTO "feed_hooks_hook" ("feedId", "hookId") VALUES (30, 50), (32, 53), (999, 50), (30, 999);

INSERT INTO "custom_query" ("id", "createdAt", "updatedAt", "userId", "name", "scope", "format", "useAiSummary", "appendAiSummary", "key", "filter", "filterout") VALUES
  (60, '2024-06-01 08:00:00', '2024-06-01 08:00:00', 2, 'Query All', 'all', 'rss2.0', 0, 0, 'custom-query-key:legacy-key-60', '{}', '{}'),
  (61, '2024-06-02 08:00:00', '2024-06-02 08:00:00', 2, 'Query Cat', 'category', 'atom', 1, 0, 'custom-query-key:legacy-key-61', '{}', '{}'),
  (62, '2024-06-03 08:00:00', '2024-06-03 08:00:00', 2, 'Query Weird', 'weird', 'xml', 0, 0, NULL, '{}', '{}'),
  (63, '2024-06-04 08:00:00', '2024-06-04 08:00:00', 2, 'Query DupKey', 'feed', 'json', 0, 1, 'custom-query-key:legacy-key-60', '{}', '{}');

INSERT INTO "custom_query_categories_category" ("customQueryId", "categoryId") VALUES (61, 10), (61, 999);
INSERT INTO "custom_query_feeds_feed" ("customQueryId", "feedId") VALUES (60, 30), (60, 999);

INSERT INTO "resource" ("id", "createdAt", "updatedAt", "userId", "url", "name", "path", "type", "size", "hash", "status") VALUES
  (70, '2024-07-01 08:00:00', '2024-07-01 08:00:00', 2, 'https://example.com/r70.png', 'r70.png', '/data/download/r70.png', 'image/png', 1234, 'hash70', 'success'),
  (71, '2024-07-02 08:00:00', '2024-07-02 08:00:00', 2, 'https://example.com/r71.bin', 'r71.bin', NULL, NULL, NULL, 'hash71', 'weird'),
  (72, '2024-07-03 08:00:00', '2024-07-03 08:00:00', 1, 'https://example.com/r72.txt', 'r72.txt', '/data/download/r72.txt', 'text/plain', 10, 'hash72', 'fail');

INSERT INTO "daily_count" ("id", "createdAt", "updatedAt", "date", "rawDate", "articleCount", "resourceCount", "webhookLogCount", "feedCount", "categoryCount", "hookCount", "customQueryCount", "proxyConfigCount", "userCount") VALUES
  (80, '2024-08-01 00:00:00', '2024-08-01 00:00:00', '2024-08-01', '2024-08-01 00:00:00', 3, 3, 3, 3, 3, 4, 4, 2, 4),
  (81, '2024-08-02 00:00:00', '2024-08-02 00:00:00', '2024-08-02', '2024-08-02 00:00:00', 0, 0, 0, 0, 0, 0, 0, 0, 0);

INSERT INTO "webhook_log" ("id", "createdAt", "updatedAt", "userId", "statusCode", "type", "status", "statusText", "data", "headers", "feedId", "hookId") VALUES
  (90, '2024-09-01 08:00:00', '2024-09-01 08:00:00', 2, 200, 'webhook', 'success', 'OK', '{"ok":true,"token":"secret-token"}', '{"Authorization":"Bearer legacy-token","X-Keep":"yes"}', 30, 50),
  (91, '2024-09-02 08:00:00', '2024-09-02 08:00:00', 2, 500, 'webhook', 'weird', 'Error', 'bad-json', NULL, 999, 999),
  (92, '2024-09-03 08:00:00', '2024-09-03 08:00:00', 1, 200, 'notification', 'fail', 'Failed', '{"message":"boom"}', NULL, 32, 53);

INSERT INTO "webhook_log_articles_article" ("webhookLogId", "articleId") VALUES (90, 40), (90, 999), (92, 42);
