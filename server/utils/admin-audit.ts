/**
 * 管理端敏感操作审计日志（结构化、可归属）
 *
 * - 仅记录操作人、目标对象、动作与脱敏后的摘要字段
 * - 禁止记录密码、Token、Cookie 或完整邮箱等凭据/个人信息
 */
import { logger } from './logger'
import { sanitizeLogText } from './log-sanitize'

export type AdminAuditAction =
    | 'user.create'
    | 'user.update'
    | 'user.delete'
    | 'system.sqlite-vacuum'
    | 'system.disable-empty-feeds'

export interface AdminAuditEvent {
    action: AdminAuditAction
    actorId: string
    targetId?: string
    details?: Record<string, string | number | boolean | null | undefined>
}

export function logAdminAudit(event: AdminAuditEvent): void {
    const details = event.details
        ? Object.fromEntries(Object.entries(event.details).map(([key, value]) => [
            key,
            typeof value === 'string' ? sanitizeLogText(value, 200) : value,
        ]))
        : undefined
    logger.info('[admin-audit]', {
        action: event.action,
        actorId: event.actorId,
        ...(event.targetId ? { targetId: event.targetId } : {}),
        ...(details ? { details } : {}),
        timestamp: new Date().toISOString(),
    })
}
