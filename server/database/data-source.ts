import { DataSource } from 'typeorm'
import { getDatabaseConfig } from './index'

/**
 * TypeORM CLI 专用数据源（migration:generate / migration:run 等命令使用）。
 * 运行时统一使用 server/database/index.ts 的 getDataSource() 单例，
 * 避免 CLI 与运行时相互影响连接状态。
 */
const config = await getDatabaseConfig()

export default new DataSource(config)
