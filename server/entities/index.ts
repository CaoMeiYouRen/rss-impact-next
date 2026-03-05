export * from './base-entity'
export * from './user.entity'
export * from './session.entity'
export * from './account.entity'

import { User } from './user.entity'
import { Session } from './session.entity'
import { Account } from './account.entity'

/**
 * 所有实体类的数组
 * 用于在 DataSource 中注册所有实体
 */
export const entities = [User, Session, Account] as const
