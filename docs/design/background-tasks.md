# RSS Impact Next 后台任务设计

## 1. 概述

后台任务系统是 RSS Impact Next 的核心基础设施，负责周期性执行 RSS 抓取、内容处理、通知推送等异步任务。本文档定义基于 Nitro Tasks 的后台任务架构、调度策略、日志规范与可观测性设计。

## 2. 技术选型

| 组件 | 选型 | 用途 |
|------|------|------|
| 任务调度 | Nitro Tasks | Nuxt/Nitro 内置任务调度器，支持 cron 表达式 |
| 日志记录 | Consola | 结构化日志，支持多级别输出与格式化 |
| 任务队列（规划中） | Bull / BullMQ | 分布式任务队列，支持重试与延迟 |

## 3. 架构设计

### 3.1 目录结构

```
server/
├── tasks/                 # 任务定义目录
│   ├── index.ts          # 任务注册入口
│   ├── ping.ts           # 示例：健康检查任务
│   ├── rss-fetch.ts      # 规划中：RSS 抓取任务
│   └── notification.ts   # 规划中：通知推送任务
├── utils/
│   ├── logger.ts         # Consola 配置与实例
│   └── task-helpers.ts   # 任务工具函数（重试、幂等等）
└── api/
    └── admin/
        └── tasks.ts      # 规划中：任务管理 API
```

### 3.2 任务调度流程

```mermaid
flowchart TD
    A[Nitro Server 启动] --> B[加载 server/tasks/index.ts]
    B --> C[注册所有定时任务]
    C --> D[任务调度器启动]

    D --> E{Cron 触发条件}
    E -->|满足| F[执行任务处理器]
    E -->|不满足| E

    F --> G[记录任务开始日志]
    G --> H{执行业务逻辑}

    H -->|成功| I[记录成功日志]
    H -->|失败| J[记录错误日志]

    I --> K[更新任务状态]
    J --> L{需要重试?}
    L -->|是| M[指数退避重试]
    L -->|否| N[告警通知]

    M --> H
    K --> O[等待下一次调度]
    N --> O
```

## 4. Nitro Tasks 集成

### 4.1 任务注册机制

Nitro Tasks 通过文件约定自动注册定时任务。在 `server/tasks/` 目录下导出的任务会被自动识别。

```typescript
// server/tasks/index.ts
import type { NitroTask } from 'nitropack'

/**
 * 任务注册入口
 * 所有任务在此统一导出，便于管理与调试
 */
export const tasks: NitroTask[] = [
  {
    meta: {
      name: 'ping',
      description: '健康检查任务，每分钟执行一次',
    },
    handler: async (context) => {
      const { logger } = context
      logger.info('Ping task executed')
    },
  },
]
```

### 4.2 Cron 配置

任务调度通过环境变量或 Nitro 配置进行声明：

```typescript
// nuxt.config.ts 扩展
export default defineNuxtConfig({
  nitro: {
    experimental: {
      tasks: true,
    },
    tasks: {
      // 配置任务调度规则
      ping: {
        cron: '* * * * *', // 每分钟执行
      },
    },
  },
})
```

### 4.3 示例：Ping 任务

```typescript
// server/tasks/ping.ts
import type { NitroTask } from 'nitropack'
import { consola as logger } from 'consola'

/**
 * Ping 健康检查任务
 *
 * 用途：
 * - 验证任务调度系统正常运行
 * - 定期输出心跳日志，便于监控
 * - 可扩展为服务健康探测
 */
export const pingTask: NitroTask = {
  meta: {
    name: 'ping',
    description: '每分钟执行一次的健康检查任务',
  },
  handler: async (context) => {
    const startTime = Date.now()

    logger.withTag('task').info('Ping task started')

    // 模拟简单检查逻辑
    const result = {
      timestamp: new Date().toISOString(),
      status: 'ok',
      uptime: process.uptime(),
      memory: process.memoryUsage(),
    }

    logger.withTag('task').success('Ping task completed', {
      duration: `${Date.now() - startTime}ms`,
      result,
    })

    return result
  },
}

export default pingTask
```

## 5. Consola 日志规范

### 5.1 日志配置

```typescript
// server/utils/logger.ts
import { consola } from 'consola'

/**
 * 统一日志实例配置
 *
 * 级别说明：
 * - fatal: 导致服务终止的严重错误
 * - error: 错误异常，但服务可继续
 * - warn: 警告信息，需要关注但不影响运行
 * - log: 一般信息输出
 * - info: 关键业务流程信息
 * - success: 操作成功确认
 * - debug: 调试信息，仅开发环境
 * - trace: 详细追踪信息，仅开发环境
 */
export const logger = consola.withTag('rss-impact')

// 根据环境配置日志级别
if (process.env.NODE_ENV === 'production') {
  logger.level = 'info'
} else {
  logger.level = 'debug'
}

export default logger
```

### 5.2 任务日志格式

任务日志应遵循统一格式，便于解析与监控：

```typescript
// 推荐日志格式
logger.withTag('task').info('TaskName: action description', {
  taskId: 'unique-task-id',
  executionId: 'execution-trace-id',
  duration: '123ms',
  status: 'success',
  metadata: { /* 任务相关数据 */ },
})
```

### 5.3 日志级别使用规范

| 场景 | 级别 | 示例 |
|------|------|------|
| 任务开始/结束 | `info` | `RSS fetch started for feed: ${feedUrl}` |
| 任务成功 | `success` | `Successfully processed 25 articles` |
| 可恢复错误 | `warn` | `Feed timeout, will retry: ${feedUrl}` |
| 任务失败 | `error` | `Failed to parse RSS: ${error.message}` |
| 详细调试 | `debug` | `Parsing article XML structure...` |

## 6. 任务状态监控

### 6.1 状态追踪

每个任务执行应记录以下状态信息：

```typescript
interface TaskExecution {
  id: string              // 执行唯一 ID
  taskName: string        // 任务名称
  status: 'pending' | 'running' | 'success' | 'failed'
  startedAt: Date
  completedAt?: Date
  duration?: number       // 执行耗时（毫秒）
  error?: string          // 错误信息
  retryCount?: number     // 重试次数
  metadata?: Record<string, unknown>
}
```

### 6.2 错误处理策略

```typescript
// server/utils/task-helpers.ts
import { logger } from './logger'

/**
 * 任务执行包装器
 * 统一处理错误、日志与重试逻辑
 */
export async function runTask<T>(
  taskName: string,
  handler: () => Promise<T>,
  options: {
    maxRetries?: number
    retryDelay?: number
  } = {}
): Promise<T> {
  const { maxRetries = 3, retryDelay = 1000 } = options
  let retryCount = 0

  while (retryCount <= maxRetries) {
    try {
      const startTime = Date.now()
      logger.withTag('task').info(`${taskName} started (attempt ${retryCount + 1})`)

      const result = await handler()

      const duration = Date.now() - startTime
      logger.withTag('task').success(`${taskName} completed in ${duration}ms`)

      return result
    } catch (error) {
      retryCount++

      if (retryCount > maxRetries) {
        logger.withTag('task').error(`${taskName} failed after ${maxRetries} retries`, {
          error: error instanceof Error ? error.message : String(error),
        })
        throw error
      }

      const delay = retryDelay * Math.pow(2, retryCount - 1) // 指数退避
      logger.withTag('task').warn(`${taskName} failed, retrying in ${delay}ms`, {
        attempt: retryCount,
        error: error instanceof Error ? error.message : String(error),
      })

      await new Promise(resolve => setTimeout(resolve, delay))
    }
  }

  throw new Error('Task execution failed')
}
```

### 6.3 健康检查 API（规划中）

```typescript
// server/api/admin/health/tasks.ts
export default defineEventHandler(async (event) => {
  // 验证管理员权限
  // const user = await requireAdmin(event)

  const health = {
    status: 'healthy',
    tasks: [
      {
        name: 'ping',
        lastExecution: new Date().toISOString(),
        status: 'success',
        nextExecution: new Date(Date.now() + 60000).toISOString(),
      },
    ],
  }

  return health
})
```

## 7. RSS 抓取任务设计（Phase 2 预设计）

### 7.1 任务接口预留

```typescript
// server/tasks/rss-fetch.ts (Phase 2)
import type { NitroTask } from 'nitropack'
import { runTask } from '../utils/task-helpers'
import { logger } from '../utils/logger'

/**
 * RSS 抓取任务
 *
 * 职责：
 * - 从数据库获取活跃订阅源列表
 * - 并发抓取 RSS/Atom 内容
 * - 解析并入库新文章
 * - 更新订阅源状态（最后抓取时间、错误计数）
 */
export const rssFetchTask: NitroTask = {
  meta: {
    name: 'rss-fetch',
    description: '周期性抓取所有活跃订阅源',
  },
  handler: async (context) => {
    await runTask('rss-fetch', async () => {
      // TODO: Phase 2 实现
      // 1. 获取活跃订阅源
      // 2. 并发抓取 RSS
      // 3. 解析与去重
      // 4. 入库与状态更新

      logger.withTag('rss').info('RSS fetch task placeholder')
    })
  },
}

export default rssFetchTask
```

### 7.2 抓取策略规划

| 策略项 | 方案 | 说明 |
|--------|------|------|
| 调度频率 | 每 15 分钟 | 可配置，支持单独订阅源自定义频率 |
| 并发控制 | p-queue | 限制同时抓取数，避免压垮目标服务器 |
| 超时设置 | 30 秒 | 单个请求超时时间 |
| 失败重试 | 指数退避，最多 3 次 | 失败后逐步延长重试间隔 |
| 用户代理 | 自定义 UA | 标识来源，便于被爬取方识别 |

## 8. 验收标准

### 8.1 Phase 1（当前）

- [ ] 成功注册 Ping 任务，每分钟执行一次
- [ ] 控制台输出结构化任务日志
- [ ] 日志包含任务名称、执行时间、状态信息

### 8.2 Phase 2（规划中）

- [ ] RSS 抓取任务正常运行
- [ ] 任务失败时正确记录并重试
- [ ] 提供任务状态查询 API

## 9. 相关文档

- [开发规范](../standards/development.md)
- [API 规范](../standards/api.md)
- [路线图](../plan/roadmap.md)

## 10. 外部参考

- [Nitro Tasks 文档](https://nitro.unjs.io/guide/tasks)
- [Consola 文档](https://github.com/unjs/consola)
