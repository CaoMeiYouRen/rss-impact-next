export * from './user.entity'
export * from './session.entity'
export * from './account.entity'

import { UserSchema } from './user.entity'
import { SessionSchema } from './session.entity'
import { AccountSchema } from './account.entity'

/**
 * 所有实体 Schema 的数组
 * 用于在 DataSource 中注册所有实体
 */
export const entities = [UserSchema, SessionSchema, AccountSchema]
