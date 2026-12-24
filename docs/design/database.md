# 数据库设计文档

## 1. 概述

本文档定义 RSS Impact Next 的数据库架构设计，基于 TypeORM 实现，支持多数据库适配（SQLite/PostgreSQL/MySQL）。

### 1.1 设计目标

- **多数据库支持**：开发环境使用 SQLite，生产环境支持 PostgreSQL 和 MySQL
- **类型安全**：利用 TypeORM 的 TypeScript 装饰器与类型推导
- **可迁移性**：通过 Migration 实现版本化 Schema 管理
- **性能优化**：合理的索引设计与查询优化策略

### 1.2 技术选型

| 组件 | 选型 | 说明 |
|------|------|------|
| ORM | TypeORM | 成熟稳定的 Node.js ORM，支持多数据库 |
| 开发数据库 | SQLite | 轻量级，无需额外服务，文件存储 |
| 生产数据库 | PostgreSQL / MySQL | 根据部署环境选择，PostgreSQL 优先 |
| 迁移工具 | TypeORM Migration | 内置迁移系统，支持版本回滚 |

## 2. TypeORM 配置与多数据库适配

数据库层集中维护在 `server/database/` 目录：

- `server/database/index.ts`：数据源配置与单例连接管理。
- `server/database/naming-strategy.ts`：蛇形命名策略。
- `server/database/type.ts`：跨数据库日期类型适配（`getDateType`）。

### 2.1 数据源配置

使用环境变量控制数据库连接类型，采用蛇形命名策略，实体动态导入以避免 ESM 初始化时序问题：

```typescript
// server/database/index.ts
import { DataSource, DataSourceOptions } from 'typeorm'
import { SnakeCaseNamingStrategy } from './naming-strategy'

// 动态导入实体类（避免通过 index 聚合导出导致 ESM 初始化时序问题）
const [{ User }, { Session }, { Account }, { Category }, { Feed }, { Article }, { ProxyConfig }] = await Promise.all([
  import('@/server/entities/user.entity'),
  import('@/server/entities/session.entity'),
  import('@/server/entities/account.entity'),
  import('@/server/entities/category.entity'),
  import('@/server/entities/feed.entity'),
  import('@/server/entities/article.entity'),
  import('@/server/entities/proxy-config.entity'),
])
const entities = [User, Session, Account, Category, Feed, Article, ProxyConfig]

const getDatabaseConfig = async (): Promise<DataSourceOptions> => {
  const dbType = process.env.DATABASE_TYPE || 'sqlite'
  const isDev = process.env.NODE_ENV !== 'production'

  const baseConfig: Partial<DataSourceOptions> = {
    namingStrategy: new SnakeCaseNamingStrategy(),
    // schema 由迁移统一管理：仅当显式开启 DB_SYNCHRONIZE 时才同步（开发调试兜底）
    synchronize: process.env.DB_SYNCHRONIZE === 'true',
    // 开发环境启动时自动执行迁移，生产环境由部署流程显式 migration:run
    migrationsRun: isDev || process.env.DB_MIGRATIONS_RUN === 'true',
    logging: process.env.DB_LOGGING === 'true',
    entities,
    migrations: ['server/migrations/**/*{.ts,.js}'],
  }

  switch (dbType) {
    case 'sqlite':
      return {
        ...baseConfig,
        type: 'better-sqlite3',
        database: process.env.DB_PATH || '.data/rss-impact.db',
      } as DataSourceOptions
    case 'postgres':
      return {
        ...baseConfig,
        type: 'postgres',
        host: process.env.DB_HOST || 'localhost',
        port: Number(process.env.DB_PORT) || 5432,
        username: process.env.DB_USER || 'postgres',
        password: process.env.DB_PASSWORD,
        database: process.env.DB_NAME || 'rss_impact',
      } as DataSourceOptions
    case 'mysql':
      return {
        ...baseConfig,
        type: 'mysql',
        host: process.env.DB_HOST || 'localhost',
        port: Number(process.env.DB_PORT) || 3306,
        username: process.env.DB_USER || 'root',
        password: process.env.DB_PASSWORD,
        database: process.env.DB_NAME || 'rss_impact',
      } as DataSourceOptions
    default:
      throw new Error(`Unsupported database type: ${dbType}`)
  }
}

let dataSource: DataSource | null = null
let dataSourcePromise: Promise<DataSource> | null = null
let cachedConfig: DataSourceOptions | null = null

export async function getDataSource(): Promise<DataSource> {
  if (dataSource?.isInitialized) {
    return dataSource
  }
  if (dataSourcePromise) {
    return dataSourcePromise
  }

  dataSourcePromise = (async () => {
    const config = await getDatabaseConfig()
    dataSource = new DataSource(config)
    await dataSource.initialize()
    return dataSource
  })()

  return dataSourcePromise
}

export async function getDatabase(): Promise<DataSource> {
  return getDataSource()
}
```

> 配置入口说明：
> - `getDatabaseConfig` 从 `server/database/index.ts` 导出，供运行时与 TypeORM CLI 共用。
> - TypeORM CLI 使用 `server/database/data-source.ts`（导出 DataSource 实例），避免与运行时单例相互影响。
> - 日期类型适配函数 `getDateType` 定义在 `server/database/type.ts`（详见 [2.3](#23-数据库兼容性策略)）。

### 2.2 数据库连接初始化

统一通过 `server/database/index.ts` 管理单例连接与生命周期：

```typescript
// server/database/index.ts
import { getDataSource } from '@/server/database'
import { logger } from '@/server/utils/logger'

export async function initializeDatabase() {
  try {
    const ds = await getDataSource()
    logger.success('Database connection established')
    return ds
  } catch (error) {
    logger.error('Database connection failed:', error)
    throw error
  }
}

export async function closeDatabase() {
  const ds = await getDataSource()
  if (ds.isInitialized) {
    await ds.destroy()
    logger.info('Database connection closed')
  }
}
```

### 2.3 数据库兼容性策略

为了解决多数据库（SQLite, MySQL, PostgreSQL）之间的差异，项目提供了 `CustomColumn` 装饰器，用于统一字段声明并自动处理兼容性逻辑。

| 特性 | SQLite | PostgreSQL | MySQL | 处理策略 |
|------|--------|------------|-------|----------|
| 唯一主键 | ✅ | ✅ | ✅ | 统一使用 Snowflake ID (String/Varchar) |
| JSON 类型 | ✅ | ✅ | ✅ | 统一使用 `CustomColumn({ type: 'json' })` |
| 日期类型 | `datetime` | `timestamp` | `datetime` | 实体侧统一用 `getDateType()` 适配；迁移 SQL 由 `scripts/fix-migrations.mjs` 双分支化（见 [4.4](#44-多数据库迁移兼容)） |
| 全文搜索 | 部分支持 | ✅ | ✅ | 预留扩展，初期用 LIKE |
| 事务 | ✅ | ✅ | ✅ | 统一使用 TypeORM 事务 API |
| 索引 | ✅ | ✅ | ✅ | 统一通过 `CustomColumn({ index: true })` 定义 |

## 3. 核心数据模型

### 3.1 实体关系图

> 实体均为单数表名（`SnakeCaseNamingStrategy` 生成），主键统一使用雪花 ID（`varchar` 字符串）。

```mermaid
erDiagram
    user ||--o{ session : "拥有"
    user ||--o{ account : "关联"
    user ||--o{ feed : "订阅"
    user ||--o{ category : "组织"
    user ||--o{ article : "阅读"
    user ||--o{ hook : "配置"
    user ||--o{ hook_log : "触发"
    user ||--o{ proxy_config : "配置"
    user ||--o{ custom_query : "配置"
    user ||--o{ resource : "下载"
    user ||--o{ daily_count : "统计"

    category ||--o{ feed : "包含"
    feed ||--o{ article : "产生"
    feed ||--o{ hook_log : "记录"
    hook ||--o{ hook_log : "执行"

    feed }o--|| proxy_config : "使用"
    hook }o--|| proxy_config : "使用"

    feed }o--o{ hook : "触发"
    feed }o--o{ custom_query : "关联"
    category }o--o{ custom_query : "关联"
    hook_log }o--o{ article : "关联"
```

### 3.2 基础实体定义

> 说明：以下实体为已实现代码（`server/entities/*`），所有实体继承 `BaseEntity`（雪花 ID 主键 + 审计字段），数据库字段名由 `SnakeCaseNamingStrategy` 自动转为 `snake_case`。

#### 3.2.1 基础实体 (BaseEntity)

```typescript
// server/entities/base-entity.ts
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
```

#### 3.2.2 用户表 (user)

```typescript
// server/entities/user.entity.ts
export enum UserRole {
    ADMIN = 'admin',
    USER = 'user',
}

@Entity('user')
export class User extends BaseEntity {
    @CustomColumn({ type: 'varchar', length: 255, unique: true })
    email: string

    @CustomColumn({ type: 'varchar', length: 255, nullable: true })
    password?: string | null

    @CustomColumn({ type: 'varchar', length: 255, nullable: true })
    name: string | null

    @CustomColumn({ type: 'varchar', length: 255, default: UserRole.USER })
    role: UserRole

    @CustomColumn({ type: 'boolean', name: 'email_verified', default: false })
    emailVerified: boolean

    @CustomColumn({ type: 'text', nullable: true })
    image?: string | null

    @OneToMany('Session', 'user')
    sessions?: Session[]

    @OneToMany('Account', 'user')
    accounts?: Account[]
}
```

> 与旧版 `User` 的差异：旧版 `username` + `roles[]`（多角色）+ `accessToken` + `auth0Id`，新版以 `email` 为主登录名、`role` 为单角色。旧版 `username` 迁移到 `name`，`roles` 取最高权限角色迁移到 `role`，`accessToken` 与 `auth0Id` 迁移到 `account` 表。

#### 3.2.3 会话表 (session)

```typescript
// server/entities/session.entity.ts
@Entity('session')
@Index('idx_session_user_id', ['userId'])
export class Session extends BaseEntity {
    @CustomColumn({ type: 'datetime', name: 'expires_at' })
    expiresAt: Date

    @CustomColumn({ type: 'varchar', length: 255, unique: true })
    token: string

    @CustomColumn({ type: 'varchar', length: 255, name: 'ip_address', nullable: true })
    ipAddress?: string | null

    @CustomColumn({ type: 'text', name: 'user_agent', nullable: true })
    userAgent?: string | null

    @CustomColumn({ type: 'varchar', length: 255, name: 'user_id' })
    userId: string

    @ManyToOne('User', 'sessions', { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'user_id' })
    user?: User
}
```

#### 3.2.4 账户表 (account)

```typescript
// server/entities/account.entity.ts
export enum AccountProvider {
    GOOGLE = 'google',
    GITHUB = 'github',
    EMAIL = 'email',
}

@Entity('account')
@Index('idx_account_user_id', ['userId'])
export class Account extends BaseEntity {
    @CustomColumn({ type: 'varchar', length: 255, name: 'account_id' })
    accountId: string

    @CustomColumn({ type: 'varchar', length: 255, name: 'provider_id' })
    providerId: string

    @CustomColumn({ type: 'varchar', length: 255, name: 'user_id' })
    userId: string

    @CustomColumn({ type: 'text', name: 'access_token', nullable: true })
    accessToken?: string | null

    @CustomColumn({ type: 'text', name: 'refresh_token', nullable: true })
    refreshToken?: string | null

    @CustomColumn({ type: 'text', name: 'id_token', nullable: true })
    idToken?: string | null

    @CustomColumn({ type: 'datetime', name: 'access_token_expires_at', nullable: true })
    accessTokenExpiresAt?: Date | null

    @CustomColumn({ type: 'datetime', name: 'refresh_token_expires_at', nullable: true })
    refreshTokenExpiresAt?: Date | null

    @CustomColumn({ type: 'text', nullable: true })
    scope?: string | null

    @CustomColumn({ type: 'text', nullable: true })
    password?: string | null

    @ManyToOne('User', 'accounts', { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'user_id' })
    user?: User
}
```

> 说明：`account` 表兼容 Better-Auth 的 OAuth 账户模型，旧版 `user.auth0Id` 可迁移为一条 `providerId = 'auth0'` 的记录。

### 3.3 RSS 相关实体

> 说明：以下实体为已实现代码（`server/entities/*`），字段对齐旧版 `rss-impact-server/src/db/models/*`，主键统一使用雪花 ID（`BaseEntity`），外键使用雪花 ID 字符串。
> 索引约定：`guid` 与 `pubDate` 仅使用类级命名索引（`idx_article_guid`、`idx_article_feed_pubdate`），避免与字段级匿名索引重复导致写入放大。

#### 3.3.1 分类表 (category)

```typescript
// server/entities/category.entity.ts (已实现)
import { Entity, Index, OneToMany } from 'typeorm'
import { CustomColumn } from '@/server/decorators/custom-column'
import { BaseEntity } from './base-entity'
import type { Feed } from './feed.entity'

@Entity('category')
@Index('idx_category_user_id', ['userId'])
export class Category extends BaseEntity {
    @CustomColumn({ type: 'varchar', length: 255 })
    userId: string

    @CustomColumn({ type: 'varchar', length: 256, index: true })
    name: string

    @CustomColumn({ type: 'text', nullable: true })
    description?: string | null

    @OneToMany('Feed', 'category')
    feeds?: Feed[]
}
```

> 对齐旧版 `Category`：`name`（索引）、`description`。删除旧版与 CustomQuery 的多对多关系（Phase 3 按需补充）。

#### 3.3.2 订阅源表 (feed)

```typescript
// server/entities/feed.entity.ts (已实现)
import { Entity, Index, ManyToOne, JoinColumn, OneToMany } from 'typeorm'
import { CustomColumn } from '@/server/decorators/custom-column'
import { BaseEntity } from './base-entity'
import type { Category } from './category.entity'
import type { ProxyConfig } from './proxy-config.entity'
import type { Article } from './article.entity'

@Entity('feed')
@Index('idx_feed_user_id', ['userId'])
export class Feed extends BaseEntity {
    @CustomColumn({ type: 'varchar', length: 255 })
    userId: string

    @CustomColumn({ type: 'varchar', length: 2048, index: true })
    url: string

    @CustomColumn({ type: 'varchar', length: 256, index: true })
    title: string

    @CustomColumn({ type: 'text', nullable: true })
    description?: string | null

    @CustomColumn({ type: 'varchar', length: 2048, nullable: true })
    imageUrl?: string | null

    @CustomColumn({ type: 'varchar', length: 256, default: 'EVERY_10_MINUTES' })
    cron: string

    @CustomColumn({ type: 'boolean', default: true })
    isEnabled: boolean

    @CustomColumn({ type: 'varchar', length: 255, nullable: true })
    categoryId?: string | null

    @CustomColumn({ type: 'boolean', default: false })
    isFullText: boolean

    @CustomColumn({ type: 'varchar', length: 255, nullable: true })
    proxyConfigId?: string | null

    @CustomColumn({ type: 'integer', default: 0 })
    maxRetries?: number

    @CustomColumn({ type: 'datetime', nullable: true })
    lastFetchedAt?: Date | null

    @CustomColumn({ type: 'datetime', nullable: true })
    lastErrorAt?: Date | null

    @CustomColumn({ type: 'text', nullable: true })
    lastErrorMessage?: string | null

    @ManyToOne('Category', 'feeds', { onDelete: 'SET NULL' })
    @JoinColumn({ name: 'category_id' })
    category?: Category | null

    @ManyToOne('ProxyConfig', 'feeds', { onDelete: 'SET NULL' })
    @JoinColumn({ name: 'proxy_config_id' })
    proxyConfig?: ProxyConfig | null

    // hooks 多对多关系（feed_hooks）在 Phase 4 引入 Hook 实体后补充，
    // 连接表建议显式指定 @JoinTable({ name: 'feed_hooks' }) 保持与旧版一致
}
```

> 对齐旧版 `Feed`：`url`、`title`、`description`、`imageUrl`、`cron`、`isEnabled`、`categoryId`、`isFullText`、`proxyConfigId`、`maxRetries`。新增 `lastFetchedAt` / `lastErrorAt` / `lastErrorMessage` 用于采集状态追踪。`articles` 反向关系（OneToMany）在实现中补充（设计 ER 图已包含 feed→article）。

#### 3.3.3 文章表 (article)

```typescript
// server/entities/article.entity.ts (已实现)
import { Entity, Index, ManyToOne, JoinColumn } from 'typeorm'
import { CustomColumn } from '@/server/decorators/custom-column'
import { BaseEntity } from './base-entity'
import type { Feed } from './feed.entity'

@Entity('article')
@Index('idx_article_feed_pubdate', ['feedId', 'pubDate'])
@Index('idx_article_guid', ['guid'])
@Index('idx_article_user_id', ['userId'])
export class Article extends BaseEntity {
    @CustomColumn({ type: 'varchar', length: 255 })
    userId: string

    @CustomColumn({ type: 'varchar', length: 255, nullable: true })
    feedId?: string | null

    @CustomColumn({ type: 'varchar', length: 2048 })
    guid: string

    @CustomColumn({ type: 'varchar', length: 2048, nullable: true })
    link?: string | null

    @CustomColumn({ type: 'varchar', length: 256, nullable: true })
    title?: string | null

    @CustomColumn({ type: 'text', nullable: true })
    content?: string | null

    @CustomColumn({ type: 'text', nullable: true })
    contentSnippet?: string | null

    @CustomColumn({ type: 'varchar', length: 1024, nullable: true })
    summary?: string | null

    @CustomColumn({ type: 'text', nullable: true })
    aiSummary?: string | null

    @CustomColumn({ type: 'datetime', nullable: true })
    pubDate?: Date | null

    @CustomColumn({ type: 'varchar', length: 128, nullable: true })
    author?: string | null

    @CustomColumn({ type: 'json', nullable: true })
    categories?: string[] | null

    @CustomColumn({ type: 'text', nullable: true })
    enclosureUrl?: string | null

    @CustomColumn({ type: 'varchar', length: 128, nullable: true })
    enclosureType?: string | null

    @CustomColumn({ type: 'bigint', nullable: true })
    enclosureLength?: number | null

    @CustomColumn({ type: 'boolean', default: false })
    isRead?: boolean

    @ManyToOne('Feed', 'articles', { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'feed_id' })
    feed?: Feed | null
}
```

> 对齐旧版 `Article`：`guid`（去重）、`link`、`title`、`content`、`contentSnippet`、`summary`、`aiSummary`、`pubDate`、`author`、`categories`、`enclosureUrl`、`enclosureType`、`enclosureLength`。新增 `isRead` 标记已读（旧版通过独立已读表实现，新版简化为字段 + 用户隔离）。`enclosureLengthFormat` 为派生字段不入库。

### 3.4 Hook 相关实体

> 说明：Phase 4 规划实现，字段对齐旧版 `hook.entity.ts`、`webhook-log.entity.ts`，新增执行日志实体。

#### 3.4.1 Hook 表 (hook)

```typescript
// server/entities/hook.entity.ts (Phase 4 规划)
import { Entity, Index, ManyToOne, JoinColumn, ManyToMany, JoinTable } from 'typeorm'
import { CustomColumn } from '@/server/decorators/custom-column'
import { BaseEntity } from './base-entity'
import type { Feed } from './feed.entity'
import type { ProxyConfig } from './proxy-config.entity'

export enum HookType {
    NOTIFICATION = 'notification',
    WEBHOOK = 'webhook',
    DOWNLOAD = 'download',
    BIT_TORRENT = 'bitTorrent',
    AI_SUMMARY = 'aiSummary',
    REGULAR = 'regular',
}

@Entity('hook')
@Index('idx_hook_user_id', ['userId'])
export class Hook extends BaseEntity {
    @CustomColumn({ type: 'varchar', length: 255 })
    userId: string

    @CustomColumn({ type: 'varchar', length: 256, index: true })
    name: string

    @CustomColumn({ type: 'varchar', length: 128 })
    type: HookType

    @CustomColumn({ type: 'json', default: '{}' })
    config: Record<string, unknown>

    @CustomColumn({ type: 'json', default: '{}' })
    filter: Record<string, unknown>

    @CustomColumn({ type: 'json', default: '{}' })
    filterout: Record<string, unknown>

    @CustomColumn({ type: 'boolean', default: false })
    isReversed: boolean

    @CustomColumn({ type: 'varchar', length: 255, nullable: true })
    proxyConfigId?: string | null

    @ManyToOne('ProxyConfig', 'hooks', { onDelete: 'SET NULL' })
    @JoinColumn({ name: 'proxy_config_id' })
    proxyConfig?: ProxyConfig | null

    @ManyToMany('Feed', 'hooks')
    @JoinTable()
    feeds?: Feed[]
}
```

> 对齐旧版 `Hook`：`name`、`type`（6 类）、`config`（JSON）、`filter`（触发条件）、`filterout`（排除规则）、`isReversed`（反转触发）、`proxyConfigId`、`feeds` 多对多。多对多关系表由旧版 `feed_hooks` 迁移为 `hook_feeds_feeds`（SnakeCaseNamingStrategy 生成）。

#### 3.4.2 Hook 执行日志表 (hook_log)

```typescript
// server/entities/hook-log.entity.ts (Phase 4 规划)
import { Entity, Index, ManyToOne, JoinColumn } from 'typeorm'
import { CustomColumn } from '@/server/decorators/custom-column'
import { BaseEntity } from './base-entity'
import type { Hook } from './hook.entity'
import type { Feed } from './feed.entity'

export enum LogType {
    NOTIFICATION = 'notification',
    WEBHOOK = 'webhook',
}

export enum LogStatus {
    SUCCESS = 'success',
    FAIL = 'fail',
    UNKNOWN = 'unknown',
}

@Entity('hook_log')
@Index('idx_hook_log_user_id', ['userId'])
export class HookLog extends BaseEntity {
    @CustomColumn({ type: 'varchar', length: 255 })
    userId: string

    @CustomColumn({ type: 'varchar', length: 255, nullable: true })
    hookId?: string | null

    @CustomColumn({ type: 'varchar', length: 255, nullable: true })
    feedId?: string | null

    @CustomColumn({ type: 'varchar', length: 16 })
    type: LogType

    @CustomColumn({ type: 'varchar', length: 16 })
    status: LogStatus

    @CustomColumn({ type: 'integer', nullable: true })
    statusCode?: number | null

    @CustomColumn({ type: 'varchar', length: 128, nullable: true })
    statusText?: string | null

    @CustomColumn({ type: 'json', nullable: true })
    data?: unknown

    @CustomColumn({ type: 'json', nullable: true })
    headers?: Record<string, unknown>

    @CustomColumn({ type: 'integer', default: 0 })
    retryCount?: number

    @ManyToOne('Hook', 'logs', { onDelete: 'SET NULL' })
    @JoinColumn({ name: 'hook_id' })
    hook?: Hook | null

    @ManyToOne('Feed', 'logs', { onDelete: 'SET NULL' })
    @JoinColumn({ name: 'feed_id' })
    feed?: Feed | null
}
```

> 对齐旧版 `WebhookLog`：`type`（webhook/notification）、`status`（success/fail/unknown）、`statusCode`、`statusText`、`data`、`headers`、`feedId`、`hookId`。新增 `retryCount` 支持重试追踪，文章关联通过 `hook_log_article` 连接表实现。

### 3.5 其他业务实体

> 说明：以下实体对齐旧版 `custom-query.entity.ts`、`proxy-config.entity.ts`、`resource.entiy.ts`、`daily-count.entity.ts`。`ProxyConfig` 已在 Phase 2 实现（含 feeds 反向关系），其余规划在 Phase 3~5 实现。

#### 3.5.1 代理配置表 (proxy_config)

```typescript
// server/entities/proxy-config.entity.ts（已实现）
import { Entity, Index, OneToMany } from 'typeorm'
import { CustomColumn } from '@/server/decorators/custom-column'
import { BaseEntity } from './base-entity'
import type { Feed } from './feed.entity'

@Entity('proxy_config')
@Index('idx_proxy_config_user_id', ['userId'])
export class ProxyConfig extends BaseEntity {
    @CustomColumn({ type: 'varchar', length: 255 })
    userId: string

    @CustomColumn({ type: 'varchar', length: 256, index: true })
    name: string

    @CustomColumn({ type: 'varchar', length: 2048 })
    url: string

    @OneToMany('Feed', 'proxyConfig')
    feeds?: Feed[]
}
```

> 对齐旧版 `ProxyConfig`：`name`、`url`（支持 http/https/socks/socks5）。

#### 3.5.2 自定义查询表 (custom_query)

```typescript
// server/entities/custom-query.entity.ts (Phase 3 规划)
import { Entity, Index, ManyToMany, JoinTable } from 'typeorm'
import { CustomColumn } from '@/server/decorators/custom-column'
import { BaseEntity } from './base-entity'
import type { Category } from './category.entity'
import type { Feed } from './feed.entity'

export enum CustomQueryScope {
    ALL = 'all',
    CATEGORY = 'category',
    FEED = 'feed',
}

export enum CustomQueryFormat {
    RSS_2_0 = 'rss2.0',
    ATOM = 'atom',
    JSON = 'json',
}

@Entity('custom_query')
@Index('idx_custom_query_user_id', ['userId'])
export class CustomQuery extends BaseEntity {
    @CustomColumn({ type: 'varchar', length: 255 })
    userId: string

    @CustomColumn({ type: 'varchar', length: 256 })
    name: string

    @CustomColumn({ type: 'varchar', length: 32, default: 'all' })
    scope: CustomQueryScope

    @CustomColumn({ type: 'varchar', length: 32, default: 'rss2.0' })
    format: CustomQueryFormat

    @CustomColumn({ type: 'boolean', default: false })
    useAiSummary: boolean

    @CustomColumn({ type: 'boolean', default: false })
    appendAiSummary: boolean

    @CustomColumn({ type: 'varchar', length: 256, nullable: true, unique: true })
    key: string | null

    @CustomColumn({ type: 'json', default: '{}' })
    filter: Record<string, unknown>

    @CustomColumn({ type: 'json', default: '{}' })
    filterout: Record<string, unknown>

    @ManyToMany('Category', 'customQueries')
    @JoinTable()
    categories?: Category[]

    @ManyToMany('Feed', 'customQueries')
    @JoinTable()
    feeds?: Feed[]
}
```

> 对齐旧版 `CustomQuery`：`name`、`scope`（all/category/feed）、`format`（rss2.0/atom/json）、`useAiSummary`、`appendAiSummary`、`key`（访问令牌）、`filter` / `filterout`（JSON 查询条件）。`categories` / `feeds` 多对多关系通过连接表实现。

#### 3.5.3 资源表 (resource)

```typescript
// server/entities/resource.entity.ts (Phase 5 规划)
import { Entity, Index } from 'typeorm'
import { CustomColumn } from '@/server/decorators/custom-column'
import { BaseEntity } from './base-entity'

export enum ResourceStatus {
    SUCCESS = 'success',
    FAIL = 'fail',
    SKIP = 'skip',
    UNKNOWN = 'unknown',
}

@Entity('resource')
@Index('idx_resource_user_id', ['userId'])
export class Resource extends BaseEntity {
    @CustomColumn({ type: 'varchar', length: 255 })
    userId: string

    @CustomColumn({ type: 'text' })
    url: string

    @CustomColumn({ type: 'varchar', length: 1024, nullable: true })
    name?: string | null

    @CustomColumn({ type: 'varchar', length: 2048, nullable: true })
    path?: string | null

    @CustomColumn({ type: 'varchar', length: 128, nullable: true })
    type?: string | null

    @CustomColumn({ type: 'integer', nullable: true })
    size?: number | null

    @CustomColumn({ type: 'varchar', length: 128, index: true })
    hash: string

    @CustomColumn({ type: 'varchar', length: 16, default: 'unknown' })
    status: ResourceStatus
}
```

> 对齐旧版 `Resource`：`url`、`name`、`path`、`type`、`size`、`hash`（索引）、`status`（success/fail/skip/unknown）。

#### 3.5.4 日统计表 (daily_count)

```typescript
// server/entities/daily-count.entity.ts (Phase 5 规划)
import { Entity, Index } from 'typeorm'
import { CustomColumn } from '@/server/decorators/custom-column'
import { BaseEntity } from './base-entity'

@Entity('daily_count')
@Index('idx_daily_count_date', ['date'])
export class DailyCount extends BaseEntity {
    @CustomColumn({ type: 'varchar', length: 16, index: true })
    date: string

    @CustomColumn({ type: 'datetime', nullable: true, index: true })
    rawDate?: Date | null

    @CustomColumn({ type: 'integer', default: 0 })
    articleCount: number

    @CustomColumn({ type: 'integer', default: 0 })
    resourceCount: number

    @CustomColumn({ type: 'integer', default: 0 })
    webhookLogCount: number

    @CustomColumn({ type: 'integer', default: 0 })
    feedCount: number

    @CustomColumn({ type: 'integer', default: 0 })
    categoryCount: number

    @CustomColumn({ type: 'integer', default: 0 })
    hookCount: number

    @CustomColumn({ type: 'integer', default: 0 })
    customQueryCount: number

    @CustomColumn({ type: 'integer', default: 0 })
    proxyConfigCount: number

    @CustomColumn({ type: 'integer', default: 0 })
    userCount: number
}
```

> 对齐旧版 `DailyCount`：按日期统计文章/资源/日志/订阅/分类/Hook/查询/代理/用户数量，是管理员仪表盘的统计基础。

## 4. 迁移策略与版本管理

### 4.1 迁移文件生成

```bash
# 生成迁移文件（生成的迁移需经 scripts/fix-migrations.mjs 修正为双引擎兼容）
pnpm typeorm migration:generate -d server/database/data-source.ts server/migrations/MigrationName
node ./scripts/fix-migrations.mjs

# 运行迁移
pnpm typeorm migration:run -d server/database/data-source.ts

# 回滚迁移
pnpm typeorm migration:revert -d server/database/data-source.ts
```

> 说明：`pnpm typeorm` 已封装 Node ESM + tsconfig 路径别名（`@/`）支持（`scripts/alias-loader.mjs`），可直接加载 `.ts` 数据源与实体文件。

### 4.2 初始迁移示例

> 仅为迁移结构示意（旧版 PostgreSQL 风格）：**实际迁移文件由 `migration:generate` 生成**（SQLite 语义 + `import type`），并经 `scripts/fix-migrations.mjs` 修正为双引擎分支，见 [4.4](#44-多数据库迁移兼容)。实际初始迁移见 `server/migrations/*-InitialSchema.ts`。

```typescript
// server/migrations/1700000000000-InitialSchema.ts（结构示意）
import type { MigrationInterface, QueryRunner } from 'typeorm'

export class InitialSchema1700000000000 implements MigrationInterface {
  name = 'InitialSchema1700000000000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 用户表
    await queryRunner.query(`
      CREATE TABLE "users" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "email" varchar(255) UNIQUE NOT NULL,
        "password_hash" varchar(255) NOT NULL,
        "name" varchar(100),
        "role" varchar(20) DEFAULT 'user',
        "is_active" boolean DEFAULT true,
        "created_at" timestamp DEFAULT now(),
        "updated_at" timestamp DEFAULT now()
      )
    `)

    // 会话表
    await queryRunner.query(`
      CREATE TABLE "sessions" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "user_id" uuid NOT NULL,
        "token" varchar(255) UNIQUE NOT NULL,
        "metadata" json,
        "expires_at" timestamp NOT NULL,
        "created_at" timestamp DEFAULT now(),
        FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE
      )
    `)

    // 创建索引
    await queryRunner.query(`CREATE INDEX "idx_sessions_user_id" ON "sessions"("user_id")`)
    await queryRunner.query(`CREATE INDEX "idx_sessions_token" ON "sessions"("token")`)
    await queryRunner.query(`CREATE INDEX "idx_sessions_expires_at" ON "sessions"("expires_at")`)

    // 账户表
    await queryRunner.query(`
      CREATE TABLE "accounts" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "user_id" uuid NOT NULL,
        "provider" varchar(50) NOT NULL,
        "provider_id" varchar(255) NOT NULL,
        "profile_data" json,
        "created_at" timestamp DEFAULT now(),
        FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE,
        UNIQUE ("provider", "provider_id")
      )
    `)

    await queryRunner.query(`CREATE INDEX "idx_accounts_user_id" ON "accounts"("user_id")`)
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "accounts"`)
    await queryRunner.query(`DROP TABLE IF EXISTS "sessions"`)
    await queryRunner.query(`DROP TABLE IF EXISTS "users"`)
  }
}
```

### 4.3 迁移版本命名规范

- 格式：`{timestamp}-{description}.ts`
- timestamp 使用 13 位 Unix 毫秒时间戳
- description 使用 PascalCase，描述变更内容

示例：
- `1700000000000-InitialSchema.ts`
- `1700000000001-AddArticlesTable.ts`
- `1700000000002-AddHookSystem.ts`

### 4.4 多数据库迁移兼容

迁移文件需要考虑不同数据库的语法差异：

| 功能 | SQLite | PostgreSQL | MySQL |
|------|--------|------------|-------|
| 日期类型 | `datetime` | `timestamp` | `datetime` |
| 时间默认值 | `CURRENT_TIMESTAMP` | `now()` | `now()` |
| boolean 默认值 | `0 / 1` | `false / true` | `0 / 1` |
| 约束名作用域 | 表级 | schema 级 | schema 级 |
| JSON 类型 | 支持 | 支持 | 支持 |

**本项目采用"单迁移文件 + 驱动分支"策略**（对齐 TypeORM 官方建议"在迁移中检测数据库类型动态生成 SQL"）：

1. 迁移文件以 SQLite 语义生成（TypeORM 生成器的默认形态：`datetime`、`temporary_*` 表重建流程）。
2. `scripts/fix-migrations.mjs` 将含跨库差异的语句改写为按 `queryRunner.dataSource.options.type` 分叉的双分支：
   - `datetime` 列类型 → 其余引擎使用 `timestamp`；
   - boolean 默认值 `0/1` → 其余引擎使用 `false/true`；
   - `CURRENT_TIMESTAMP` 默认值 → 其余引擎使用 `now()`（PostgreSQL 驱动将 `CURRENT_TIMESTAMP` 归一化为 `now()` 比较，库列需存 `now()` 才可维持幂等）；
   - temporary 重建表的 UNIQUE 约束加 `UQ_TMP_` 前缀（PostgreSQL 约束名为 schema 级作用域，避免与原表同名冲突）。
3. 该脚本幂等，可在每次 `migration:generate` 后重复执行；`migration:run` 双引擎验证通过后，`migration:generate` 均应输出 "No changes"（幂等性保证）。
4. SQLite 的 `temporary_*` 表重建流程（CREATE/INSERT/DROP/RENAME）为 ANSI SQL，PostgreSQL 可直接执行，无需单独处理。

> 注意：MySQL 的日期类型与 boolean 默认值语义与 SQLite 相同（`datetime` / `0|1`），但约束名作用域为 schema 级（与 PostgreSQL 相同）；若需启用 MySQL 引擎，请调整 `scripts/fix-migrations.mjs` 的分支条件或使用独立迁移文件。

### 4.5 开发数据库与迁移

- 新环境（或空库）：`pnpm typeorm migration:run -d server/database/data-source.ts`，或直接启动 dev（`migrationsRun` 默认自动执行）。
- **已有旧开发库**（Phase 1 synchronize 模式创建、无 `migrations` 表）：新语义下 dev 启动会因建表冲突失败，需二选一：
  1. 删除旧库后重建（无业务数据时推荐）：`Remove-Item .data/rss-impact.db` 后重新启动。
  2. 保留数据：先手工执行 `migration:run` 前的基线化（将现有 schema 与实体对齐后再标记迁移），或导出数据后重建。
- `DB_SYNCHRONIZE=true` 仅作调试兜底，开启后 `migration:generate` 会因 schema 已同步而失去 diff 能力，请勿与迁移流程混用。

## 5. 索引设计与性能考虑

### 5.1 索引策略

#### 5.1.1 单列索引

```typescript
// 会话表 - 用户查询优化
@Index(['user_id'])
@Column({ type: 'uuid' })
user_id: string

// 会话表 - Token 查询优化
@Index(['token'])
@Column({ type: 'varchar', length: 255, unique: true })
token: string

// 会话表 - 过期会话清理
@Index(['expires_at'])
@Column({ type: 'timestamp' })
expires_at: Date
```

#### 5.1.2 复合索引

```typescript
// 文章表 - Feed 分页查询优化
@Index(['feed_id', 'published_at'])
export class Article {
  // ...
}

// 文章表 - GUID 唯一约束（防止重复）
@Index(['guid'], { unique: true })
@Column({ type: 'varchar', length: 2048 })
guid: string
```

#### 5.1.3 全文索引（规划中）

PostgreSQL 和 MySQL 支持全文索引，SQLite 支持有限：

```typescript
// PostgreSQL 方式
@Entity()
@Index('IDX_article_fulltext', { fulltext: true }) // 需要 TypeORM 0.3+
export class Article {
  @Column({ type: 'tsvector' }) // PostgreSQL 特定类型
  search_vector: string
}
```

### 5.2 查询优化建议

1. **N+1 查询问题**：使用 `find` 时的 `relations` 参数预加载关联
2. **分页查询**：使用 `take` 和 `skip` 实现分页
3. **选择字段**：使用 `select` 仅查询需要的字段
4. **缓存策略**：对不常变化的数据使用 Redis 缓存

```typescript
// 示例：带分页和关联的查询
const articles = await articleRepository.find({
  relations: ['feed', 'feed.user'],
  where: { feed: { user_id: userId } },
  order: { published_at: 'DESC' },
  take: 20,
  skip: (page - 1) * 20,
  select: ['id', 'title', 'link', 'published_at'],
})
```

### 5.3 连接池配置

生产环境需要合理配置连接池：

```typescript
// PostgreSQL/MySQL 连接池配置
export const dataSourceConfig = {
  // ... 其他配置
  extra: {
    max: 20, // 最大连接数
    min: 5, // 最小连接数
    idle: 10000, // 空闲连接超时（毫秒）
  },
}
```

## 6. 数据安全与备份

### 6.1 敏感数据处理

- 密码使用 bcrypt/scrypt 哈希存储，永不存储明文
- Token 使用安全随机生成，长度足够（至少 256 位）
- 日志中不记录敏感信息（密码、token 等）

### 6.2 备份策略

| 数据库 | 备份方式 | 恢复方式 |
|--------|----------|----------|
| SQLite | 复制 `.db` 文件 | 直接替换文件 |
| PostgreSQL | `pg_dump` | `psql < backup.sql` |
| MySQL | `mysqldump` | `mysql < backup.sql` |

```bash
# PostgreSQL 备份示例
pg_dump -U postgres -d rss_impact > backup_$(date +%Y%m%d).sql

# MySQL 备份示例
mysqldump -u root -p rss_impact > backup_$(date +%Y%m%d).sql
```

## 7. 环境变量配置

```bash
# .env.example
DATABASE_TYPE=sqlite # sqlite | postgres | mysql

# SQLite 配置
DB_PATH=.data/rss-impact.db

# PostgreSQL/MySQL 配置
DB_HOST=localhost
DB_PORT=5432
DB_USER=postgres
DB_PASSWORD=your_password
DB_NAME=rss_impact

# 调试配置
DB_LOGGING=false

# 迁移/同步控制
DB_SYNCHRONIZE=false       # 显式开启 TypeORM synchronize（仅调试兜底）
DB_MIGRATIONS_RUN=false    # 显式开启启动时自动迁移（开发环境默认开启）
```

## 8. 开发命令

```bash
# 生成迁移（生成后执行 scripts/fix-migrations.mjs 修正为双引擎兼容）
pnpm typeorm migration:generate -d server/database/data-source.ts server/migrations/MigrationName
node ./scripts/fix-migrations.mjs

# 运行迁移
pnpm typeorm migration:run -d server/database/data-source.ts

# 回滚迁移
pnpm typeorm migration:revert -d server/database/data-source.ts

# 显示迁移状态
pnpm typeorm migration:show -d server/database/data-source.ts

# 同步 Schema（仅显式设置 DB_SYNCHRONIZE=true 时生效）
pnpm typeorm schema:sync -d server/database/data-source.ts
```

## 9. 后续规划

- [x] Phase 2: 实现 RSS 相关实体（Category、Feed、Article、ProxyConfig），见 [迁移方案](../plan/migration.md)。
- [ ] Phase 2: 实现文章去重（GUID 索引防重复入库）与内容存储优化（采集阶段）。
- [ ] Phase 3: 实现 CustomQuery 实体及多对多关联。
- [ ] Phase 4: 实现 Hook 相关实体（Hook、HookLog）及多对多关联。
- [ ] Phase 5: 实现 Resource、DailyCount 实体与数据归档策略。
- [ ] Phase 5: 考虑全文搜索集成（PostgreSQL FTS 或 Elasticsearch）。

## 10. 旧版数据迁移

> 本节定义从旧版 `rss-impact-server` 数据库（SQLite/MySQL/Postgres）迁移到新版的策略。旧版实体定义参考 `rss-impact-server/src/db/models/*`。
>
> 注（2026-12-24）：3C 已按 [阶段 3 实施规划（草案）](../plan/drafts/2026-12-24-phase3-admin-migration-delivery-implementation-plan.md) §7 推荐默认 A 实现离线迁移 CLI（`scripts/migrate-legacy.mjs`）：**保留旧数值 ID 作为字符串主键**（不重写为雪花 ID），旧 `CustomQuery` 的 `id` 与 `key` 原样保留以兼容旧 `/api/custom-query/rss/:id?key=` 链接；真实生产旧库迁移需人工确认并在备份副本上执行。

### 10.1 迁移总览

| 旧版表 | 新版表 | 主键策略 | 迁移方式 |
|--------|--------|----------|----------|
| user | `user` | 保留旧 ID 字符串 | 转换脚本（bcrypt 密码不迁移，`auth0Id` 拆到 `account`） |
| category | `category` | 保留旧 ID 字符串 | 转换脚本 |
| feed | `feed` | 保留旧 ID 字符串 | 转换脚本 |
| article | `article` | 保留旧 ID 字符串 | 转换脚本 |
| hook | `hook` | 保留旧 ID 字符串 | 转换脚本 |
| webhook_log | `hook_log` | 保留旧 ID 字符串 | 转换脚本（data/headers 脱敏截断） |
| custom_query | `custom_query` | 保留旧 ID 字符串 | 转换脚本（保留 key，缺失/重复重生成并告警） |
| proxy_config | `proxy_config` | 保留旧 ID 字符串 | 转换脚本（含内嵌凭据/非法协议跳过） |
| resource | `resource` | 保留旧 ID 字符串 | 转换脚本 |
| daily_count | `daily_count` | 保留旧 ID 字符串 | 转换脚本 |
| sessions（旧 session 表） | `session` | 新建 | 不迁移（Better-Auth 重新登录） |
| account（旧版 auth0Id 字段） | `account` | 新建 | 从 `user.auth0Id` 拆出（providerId 默认 `auth0`） |

### 10.2 字段映射要点

| 旧版字段 | 新版字段 | 调整说明 |
|----------|----------|----------|
| `Base.id`（自增 number） | `BaseEntity.id`（string） | 保留旧数值 ID 字符串（§7 推荐默认 A）；新库后续新建记录仍用雪花 ID |
| `AclBase.userId`（bigint） | `*.userId`（varchar） | 外键类型跟随主键；用户被跳过（demo）时其业务数据跳过并告警 |
| `User.username` | `User.name` | 以 email 为主登录名 |
| `User.roles[]` | `User.role` | 多角色简化为单角色，取最高权限（admin > user）；含 demo 的用户跳过 |
| `User.password`（bcrypt） | `Account.password`（Better-Auth scrypt） | 哈希算法不兼容，不迁移；用 `--admin-email` + `MIGRATION_ADMIN_PASSWORD` 引导管理员新密码或迁移后由管理端重置 |
| `User.accessToken` | — | 默认不迁移（旧 API Token 语义未纳入；如需迁移待用户另行确认） |
| `User.auth0Id` | `Account`（providerId 默认 `auth0`，accountId=auth0Id） | 使用新 OIDC 配置时需将 `OIDC_PROVIDER_ID` 设为 `auth0`（或迁移时指定 `--auth0-provider-id`）以匹配 |
| `Feed.categoryId` / `proxyConfigId` | 同名字段（varchar） | 缺失/被跳过引用置空并告警；`cron` 未知值回退 `EVERY_10_MINUTES` |
| `Article.guid` | `Article.guid` | 保持非唯一索引（避免跨用户冲突）；旧 `isRead` 无对应字段，迁移为未读 |
| `Hook.config/filter/filterout`（simple-json） | `Hook.config/filter/filterout`（json） | 非法 JSON 回退 `{}` 并告警；未知 Hook 类型跳过 |
| `WebhookLog` | `HookLog` | 更名，新增 `retryCount=0`；data/headers 递归脱敏并截断 8KB |

### 10.3 连接表映射

> 新版多对多关系使用显式表名，迁移脚本按旧版自动连接表名读取并写入新表名。

| 旧版连接表 | 新版连接表 | 说明 |
|------------|------------|------|
| `feed_hooks_hook`（feedId, hookId） | `feed_hooks`（feed_id, hook_id） | 保留两端存在性校验 |
| `custom_query_categories_category`（customQueryId, categoryId） | `category_custom_queries`（custom_query_id, category_id） | 保留两端存在性校验 |
| `custom_query_feeds_feed`（customQueryId, feedId） | `feed_custom_queries`（custom_query_id, feed_id） | 保留两端存在性校验 |
| `webhook_log_articles_article`（webhookLogId, articleId） | `hook_log_articles`（hook_log_id, article_id） | 保留两端存在性校验 |

### 10.4 迁移步骤

1. **备份与准备**：停止写入或使用备份副本；SQLite 目标先复制文件（或使用 CLI `--backup` 通过 SQLite backup API 生成一致快照），PostgreSQL/MySQL 使用 `pg_dump`/`mysqldump`；目标库先执行新版迁移。
2. **演练（dry-run）**：`pnpm run migrate:legacy -- --source <旧库> --target <新库> --dry-run --report report.json`，核对各表 read/计划写入/跳过与告警（不写入目标；不执行最终唯一约束/长度校验）。
3. **正式迁移**：去掉 `--dry-run` 执行；旧主键与 CustomQuery key 原样保留；已存在 id 行跳过（幂等）；失败整体回滚。
4. **管理员密码引导**：`--admin-email <email>` + 环境变量 `MIGRATION_ADMIN_PASSWORD`（≥8 字符）为管理员设置 Better-Auth 兼容密码（bcrypt 哈希不迁移）；其余用户由管理端重置密码。
5. **验证**：对账各表行数与告警计数、抽查旧 CustomQuery URL、旧 UI 路由 301 重定向、旧环境变量映射（`DATABASE_*`→`DB_*`、`DATABASE_SSL`→`DB_SSL`、`SESSION_SECRET`→`BETTER_AUTH_SECRET`、`BASE_URL`→`BETTER_AUTH_URL`、`ENABLE_REGISTER`→`DISABLE_REGISTRATION`、`AUTH0_*`→`OIDC_*`）。

### 10.5 迁移脚本约定

- 迁移脚本位于 `scripts/migrate/`（入口 `scripts/migrate-legacy.mjs`，`pnpm run migrate:legacy`），转换逻辑导出纯函数便于测试。
- 源库只读（SQLite `readonly` + `query_only`；MySQL/PostgreSQL 只读会话且仅 SELECT），目标写入参数化 + 事务；禁止源/目标指向同一数据库。
- 支持 SQLite/MySQL/PostgreSQL 源与目标（真实容器实测：`scripts/migrate/engines.integration.test.mjs`，需 `MIGRATION_ENGINE_SMOKE=1` 与本地容器）。
- 报告 JSON 不包含密码、token、密钥或配置原文；旧日志 data/headers 脱敏后迁移。
