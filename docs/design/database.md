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

### 2.1 数据源配置

使用环境变量控制数据库连接类型，并采用蛇形命名策略（SnakeCaseNamingStrategy）：

```typescript
// server/config/database.ts
import { DataSource, DataSourceOptions } from 'typeorm'
import { SnakeCaseNamingStrategy } from '~/server/utils/naming-strategy'
import { config } from 'dotenv'

config()

const getDatabaseConfig = (): DataSourceOptions => {
  const dbType = process.env.DATABASE_TYPE || 'sqlite'

  const baseConfig: Partial<DataSourceOptions> = {
    namingStrategy: new SnakeCaseNamingStrategy(),
    synchronize: process.env.DB_SYNCHRONIZE === 'true',
    logging: process.env.DB_LOGGING === 'true',
    entities: ['server/entities/**/*.entity.ts'],
    migrations: ['server/migrations/**/*.ts'],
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

export const AppDataSource = new DataSource(getDatabaseConfig())
```

### 2.2 数据库连接初始化

参考成熟方案，确保单例连接并支持初始化状态检查：

```typescript
// server/utils/database.ts
import { AppDataSource } from '~/server/config/database'
import { consola } from 'consola'

let isConnected = false

export async function initializeDatabase() {
  if (isConnected && AppDataSource.isInitialized) {
    return AppDataSource
  }

  try {
    await AppDataSource.initialize()
    isConnected = true
    consola.success('Database connection established')
    return AppDataSource
  } catch (error) {
    consola.error('Database connection failed:', error)
    throw error
  }
}

export async function closeDatabase() {
  if (isConnected) {
    await AppDataSource.destroy()
    isConnected = false
    consola.info('Database connection closed')
  }
}
```

### 2.3 数据库兼容性策略

为了解决多数据库（SQLite, MySQL, PostgreSQL）之间的差异，项目提供了 `CustomColumn` 装饰器，用于统一字段声明并自动处理兼容性逻辑。

| 特性 | SQLite | PostgreSQL | MySQL | 处理策略 |
|------|--------|------------|-------|----------|
| 唯一主键 | ✅ | ✅ | ✅ | 统一使用 Snowflake ID (String/Varchar) |
| JSON 类型 | ✅ | ✅ | ✅ | 统一使用 `CustomColumn({ type: 'json' })` |
| 全文搜索 | 部分支持 | ✅ | ✅ | 预留扩展，初期用 LIKE |
| 事务 | ✅ | ✅ | ✅ | 统一使用 TypeORM 事务 API |
| 索引 | ✅ | ✅ | ✅ | 统一通过 `CustomColumn({ index: true })` 定义 |

## 3. 核心数据模型

### 3.1 实体关系图

```mermaid
erDiagram
    users ||--o{ sessions : "拥有"
    users ||--o{ accounts : "关联"
    users ||--o{ feeds : "订阅"
    users ||--o{ categories : "组织"
    users ||--o{ articles : "阅读"
    users ||--o{ hooks : "配置"
    users ||--o{ hook_executions : "触发"

    categories ||--o{ feeds : "包含"
    feeds ||--o{ articles : "产生"

    sessions }o--|| users : "属于"
    accounts }o--|| users : "属于"
    feeds }o--|| users : "属于"
    feeds }o--|| categories : "归类于"
    articles }o--|| feeds : "来自"
    articles }o--|| users : "被阅读"
    hooks }o--|| users : "属于"
    hook_executions }o--|| hooks : "执行"
    hook_executions }o--|| articles : "关联"
```

### 3.2 基础实体定义

#### 3.2.1 用户表 (users)

```typescript
// server/entities/user.entity.ts
import {
  Entity,
  PrimaryColumn,
  CreateDateColumn,
  UpdateDateColumn,
  OneToMany,
} from 'typeorm'
import { CustomColumn } from '~/server/decorators/custom-column'
import { Session } from './session.entity'
import { Account } from './account.entity'

export enum UserRole {
  ADMIN = 'admin',
  USER = 'user',
}

@Entity('users')
export class User {
  @PrimaryColumn({ type: 'varchar', length: 32 })
  id: string

  @CustomColumn({ type: 'varchar', length: 255, unique: true })
  email: string

  @CustomColumn({ type: 'varchar', length: 255 })
  password_hash: string

  @CustomColumn({ type: 'varchar', length: 100, nullable: true })
  name: string | null

  @CustomColumn({
    type: 'enum',
    enum: UserRole,
    default: UserRole.USER,
  })
  role: UserRole

  @CustomColumn({ type: 'boolean', default: true })
  is_active: boolean

  @CreateDateColumn({ type: 'timestamp' })
  created_at: Date

  @UpdateDateColumn({ type: 'timestamp' })
  updated_at: Date

  // 关系
  @OneToMany(() => Session, (session) => session.user)
  sessions: Session[]

  @OneToMany(() => Account, (account) => account.user)
  accounts: Account[]
}
```

#### 3.2.2 会话表 (sessions)

```typescript
// server/entities/session.entity.ts
import {
  Entity,
  PrimaryColumn,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm'
import { CustomColumn } from '~/server/decorators/custom-column'
import { User } from './user.entity'

@Entity('sessions')
export class Session {
  @PrimaryColumn({ type: 'varchar', length: 32 })
  id: string

  @CustomColumn({ type: 'varchar', length: 32, index: true })
  user_id: string

  @CustomColumn({ type: 'varchar', length: 255, unique: true })
  token: string

  @CustomColumn({ type: 'json', nullable: true })
  metadata: Record<string, unknown> | null

  @CustomColumn({ type: 'timestamp', index: true })
  expires_at: Date

  @CreateDateColumn({ type: 'timestamp' })
  created_at: Date

  // 关系
  @ManyToOne(() => User, (user) => user.sessions, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User
}
```

#### 3.2.3 账户表 (accounts)

```typescript
// server/entities/account.entity.ts
import {
  Entity,
  PrimaryColumn,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm'
import { CustomColumn } from '~/server/decorators/custom-column'
import { User } from './user.entity'

export enum AccountProvider {
  GOOGLE = 'google',
  GITHUB = 'github',
  EMAIL = 'email',
}

@Entity('accounts')
export class Account {
  @PrimaryColumn({ type: 'varchar', length: 32 })
  id: string

  @CustomColumn({ type: 'varchar', length: 32, index: true })
  user_id: string

  @CustomColumn({
    type: 'enum',
    enum: AccountProvider,
    index: true,
  })
  provider: AccountProvider

  @CustomColumn({ type: 'varchar', length: 255 })
  provider_id: string

  @CustomColumn({ type: 'json', nullable: true })
  profile_data: Record<string, unknown> | null

  @CreateDateColumn({ type: 'timestamp' })
  created_at: Date

  // 关系
  @ManyToOne(() => User, (user) => user.accounts, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User
}
```

### 3.3 RSS 相关实体（规划中）

以下实体为后续阶段设计，当前仅供参考：

#### 3.3.1 分类表 (categories)

```typescript
// server/entities/category.entity.ts (规划中)
import {
  Entity,
  PrimaryColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
  OneToMany,
} from 'typeorm'
import { User } from './user.entity'
import { Feed } from './feed.entity'

@Entity('categories')
export class Category {
  @PrimaryColumn({ type: 'varchar', length: 32 })
  id: string

  @Column({ type: 'varchar', length: 32 })
  user_id: string

  @Column({ type: 'varchar', length: 255 })
  name: string

  @Column({ type: 'varchar', length: 20, default: 'default' })
  color: string

  @Column({ type: 'integer', default: 0 })
  sort_order: number

  @CreateDateColumn({ type: 'timestamp' })
  created_at: Date

  @UpdateDateColumn({ type: 'timestamp' })
  updated_at: Date

  // 关系
  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User

  @OneToMany(() => Feed, (feed) => feed.category)
  feeds: Feed[]
}
```

#### 3.3.2 订阅源表 (feeds)

```typescript
// server/entities/feed.entity.ts (规划中)
import {
  Entity,
  PrimaryColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
  OneToMany,
} from 'typeorm'
import { User } from './user.entity'
import { Category } from './category.entity'
import { Article } from './article.entity'

@Entity('feeds')
export class Feed {
  @PrimaryColumn({ type: 'varchar', length: 32 })
  id: string

  @Column({ type: 'varchar', length: 32 })
  user_id: string

  @Column({ type: 'varchar', length: 32, nullable: true })
  category_id: string | null

  @Column({ type: 'varchar', length: 255 })
  title: string

  @Column({ type: 'varchar', length: 2048 })
  url: string

  @Column({ type: 'varchar', length: 2048, nullable: true })
  link: string | null

  @Column({ type: 'text', nullable: true })
  description: string | null

  @Column({ type: 'varchar', length: 2048, nullable: true })
  image_url: string | null

  @Column({ type: 'boolean', default: true })
  is_active: boolean

  @Column({ type: 'timestamp', nullable: true })
  last_fetched_at: Date | null

  @Column({ type: 'timestamp', nullable: true })
  last_error_at: Date | null

  @Column({ type: 'text', nullable: true })
  last_error_message: string | null

  @Column({ type: 'integer', default: 0 })
  fetch_count: number

  @CreateDateColumn({ type: 'timestamp' })
  created_at: Date

  @UpdateDateColumn({ type: 'timestamp' })
  updated_at: Date

  // 关系
  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User

  @ManyToOne(() => Category, (category) => category.feeds, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'category_id' })
  category: Category | null

  @OneToMany(() => Article, (article) => article.feed)
  articles: Article[]
}
```

#### 3.3.3 文章表 (articles)

```typescript
// server/entities/article.entity.ts (规划中)
import {
  Entity,
  PrimaryColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  ManyToMany,
  JoinTable,
  Index,
} from 'typeorm'
import { Feed } from './feed.entity'
import { User } from './user.entity'

@Entity('articles')
@Index(['feed_id', 'published_at'])
@Index(['guid'], { unique: true })
export class Article {
  @PrimaryColumn({ type: 'varchar', length: 32 })
  id: string

  @Column({ type: 'varchar', length: 32 })
  feed_id: string

  @Column({ type: 'varchar', length: 2048 })
  guid: string

  @Column({ type: 'varchar', length: 500 })
  title: string

  @Column({ type: 'text' })
  content: string

  @Column({ type: 'varchar', length: 2048 })
  link: string

  @Column({ type: 'varchar', length: 2048, nullable: true })
  author: string | null

  @Column({ type: 'timestamp' })
  published_at: Date

  @Column({ type: 'json', nullable: true })
  metadata: Record<string, unknown> | null

  @CreateDateColumn({ type: 'timestamp' })
  created_at: Date

  // 关系
  @ManyToOne(() => Feed, (feed) => feed.articles, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'feed_id' })
  feed: Feed

  @ManyToMany(() => User, { onDelete: 'CASCADE' })
  @JoinTable({
    name: 'article_reads',
    joinColumn: { name: 'article_id' },
    inverseJoinColumn: { name: 'user_id' },
  })
  read_by: User[]

  @ManyToMany(() => User, 'article_stars')
  @JoinTable({
    name: 'article_stars',
    joinColumn: { name: 'article_id' },
    inverseJoinColumn: { name: 'user_id' },
  })
  starred_by: User[]
}
```

### 3.4 Hook 相关实体（规划中）

```typescript
// server/entities/hook.entity.ts (规划中)
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
  OneToMany,
} from 'typeorm'
import { User } from './user.entity'
import { HookExecution } from './hook-execution.entity'

export enum HookTriggerType {
  ARTICLE_NEW = 'article_new',
  ARTICLE_KEYWORD = 'article_keyword',
  SCHEDULE = 'schedule',
}

export enum HookActionType {
  WEBHOOK = 'webhook',
  NOTIFICATION = 'notification',
  DOWNLOAD = 'download',
}

@Entity('hooks')
export class Hook {
  @PrimaryColumn({ type: 'varchar', length: 32 })
  id: string

  @Column({ type: 'varchar', length: 32 })
  user_id: string

  @Column({ type: 'varchar', length: 255 })
  name: string

  @Column({
    type: 'enum',
    enum: HookTriggerType,
  })
  trigger_type: HookTriggerType

  @Column({ type: 'json' })
  trigger_config: Record<string, unknown>

  @Column({
    type: 'enum',
    enum: HookActionType,
  })
  action_type: HookActionType

  @Column({ type: 'json' })
  action_config: Record<string, unknown>

  @Column({ type: 'boolean', default: true })
  is_active: boolean

  @CreateDateColumn({ type: 'timestamp' })
  created_at: Date

  @UpdateDateColumn({ type: 'timestamp' })
  updated_at: Date

  // 关系
  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User

  @OneToMany(() => HookExecution, (execution) => execution.hook)
  executions: HookExecution[]
}

// server/entities/hook-execution.entity.ts (规划中)
import {
  Entity,
  PrimaryColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm'
import { Hook } from './hook.entity'
import { Article } from './article.entity'

export enum HookExecutionStatus {
  PENDING = 'pending',
  RUNNING = 'running',
  SUCCESS = 'success',
  FAILED = 'failed',
}

@Entity('hook_executions')
export class HookExecution {
  @PrimaryColumn({ type: 'varchar', length: 32 })
  id: string

  @Column({ type: 'varchar', length: 32 })
  hook_id: string

  @Column({ type: 'varchar', length: 32, nullable: true })
  article_id: string | null

  @Column({
    type: 'enum',
    enum: HookExecutionStatus,
    default: HookExecutionStatus.PENDING,
  })
  status: HookExecutionStatus

  @Column({ type: 'text', nullable: true })
  error_message: string | null

  @Column({ type: 'json', nullable: true })
  response_data: Record<string, unknown> | null

  @Column({ type: 'integer', default: 0 })
  retry_count: number

  @CreateDateColumn({ type: 'timestamp' })
  created_at: Date

  @Column({ type: 'timestamp', nullable: true })
  executed_at: Date | null

  // 关系
  @ManyToOne(() => Hook, (hook) => hook.executions, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'hook_id' })
  hook: Hook

  @ManyToOne(() => Article, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'article_id' })
  article: Article | null
}
```

## 4. 迁移策略与版本管理

### 4.1 迁移文件生成

```bash
# 生成迁移文件
pnpm typeorm migration:generate -d server/config/database.ts server/migrations/InitialSchema

# 运行迁移
pnpm typeorm migration:run -d server/config/database.ts

# 回滚迁移
pnpm typeorm migration:revert -d server/config/database.ts
```

### 4.2 初始迁移示例

```typescript
// server/migrations/1700000000000-InitialSchema.ts
import { MigrationInterface, QueryRunner } from 'typeorm'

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
| UUID 生成 | `lower(hex(randomblob(4))) \|- ...` | `gen_random_uuid()` | `UUID()` |
| 自增主键 | `AUTOINCREMENT` | `SERIAL` | `AUTO_INCREMENT` |
| 时间戳 | `datetime('now')` | `now()` | `NOW()` |
| JSON 类型 | 支持 | 支持 | 支持 |

建议为不同数据库编写独立的迁移文件，或在迁移中检测数据库类型动态生成 SQL。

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
export const AppDataSource = new DataSource({
  // ... 其他配置
  extra: {
    max: 20, // 最大连接数
    min: 5, // 最小连接数
    idle: 10000, // 空闲连接超时（毫秒）
  },
})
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
```

## 8. 开发命令

```bash
# 生成迁移
pnpm typeorm migration:generate -d server/config/database.ts server/migrations/MigrationName

# 运行迁移
pnpm typeorm migration:run -d server/config/database.ts

# 回滚迁移
pnpm typeorm migration:revert -d server/config/database.ts

# 显示迁移状态
pnpm typeorm migration:show -d server/config/database.ts

# 同步 Schema（仅开发环境）
pnpm typeorm schema:sync -d server/config/database.ts
```

## 9. 后续规划

- [ ] Phase 2: 添加 RSS 相关实体（Category、Feed、Article）
- [ ] Phase 2: 实现文章去重与内容存储优化
- [ ] Phase 4: 添加 Hook 相关实体（Hook、HookExecution）
- [ ] Phase 5: 考虑全文搜索集成（PostgreSQL FTS 或 Elasticsearch）
- [ ] Phase 5: 数据分片与归档策略
