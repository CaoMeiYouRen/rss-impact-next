/**
 * Hook 配置密钥掩码与 PUT 保留工具（供 2C Hook API 使用）
 *
 * - GET 输出：按敏感 key 正则递归替换为固定掩码（notification config 值/remoteForwardKey、
 *   webhook 敏感 header、qBittorrent password、AI apiKey 等全覆盖）
 * - PUT 更新：敏感字段值为掩码、空字符串或缺失时保留已存值；仅当用户输入新值才替换
 * - 嵌套对象/数组路径同样适配；不修改入参对象，不打印/序列化配置到日志
 */
import { isSensitiveKey } from './hook-log-sanitize'

export const HOOK_SECRET_MASK = '••••••••'

function isPlainObject(value: unknown): value is Record<string, unknown> {
    if (!value || typeof value !== 'object') {
        return false
    }
    const prototype: unknown = Object.getPrototypeOf(value)
    return prototype === Object.prototype || prototype === null
}

function cloneValue(value: unknown): unknown {
    if (Array.isArray(value)) {
        return value.map((item) => cloneValue(item))
    }
    if (isPlainObject(value)) {
        const result: Record<string, unknown> = {}
        for (const [key, item] of Object.entries(value)) {
            result[key] = cloneValue(item)
        }
        return result
    }
    return value
}

function maskInternal(value: unknown, key?: string): unknown {
    if (key && isSensitiveKey(key)) {
        return HOOK_SECRET_MASK
    }
    if (Array.isArray(value)) {
        return value.map((item) => maskInternal(item))
    }
    if (isPlainObject(value)) {
        const result: Record<string, unknown> = {}
        for (const [itemKey, itemValue] of Object.entries(value)) {
            result[itemKey] = maskInternal(itemValue, itemKey)
        }
        return result
    }
    return value
}

/**
 * 返回带掩码的 Hook 配置副本（用于 GET 详情/创建/更新响应）
 */
export function maskHookSecrets(_type: string, config: unknown): unknown {
    return maskInternal(config)
}

function isHiddenSecretInput(value: unknown): boolean {
    return value === HOOK_SECRET_MASK || value === ''
}

function mergeObject(
    incoming: Record<string, unknown>,
    existing: Record<string, unknown>,
): Record<string, unknown> {
    const result: Record<string, unknown> = {}
    const keys = new Set([...Object.keys(incoming), ...Object.keys(existing)])
    for (const key of keys) {
        const hasIncoming = Object.prototype.hasOwnProperty.call(incoming, key)
        const hasExisting = Object.prototype.hasOwnProperty.call(existing, key)
        const incomingValue = hasIncoming ? incoming[key] : undefined
        const existingValue = hasExisting ? existing[key] : undefined

        if (isSensitiveKey(key)) {
            if (!hasIncoming || incomingValue === undefined || incomingValue === null || isHiddenSecretInput(incomingValue)) {
                if (hasExisting && existingValue !== undefined) {
                    result[key] = cloneValue(existingValue)
                } else if (hasIncoming) {
                    result[key] = cloneValue(incomingValue)
                }
                continue
            }
            result[key] = cloneValue(incomingValue)
            continue
        }

        if (!hasIncoming) {
            continue
        }
        result[key] = mergeValue(incomingValue, existingValue)
    }
    return result
}

function mergeArray(incoming: unknown[], existing: unknown[]): unknown[] {
    return incoming.map((item, index) => {
        const existingItem = existing[index]
        if (isHiddenSecretInput(item)) {
            return existingItem !== undefined ? cloneValue(existingItem) : item
        }
        return mergeValue(item, existingItem)
    })
}

function mergeValue(incoming: unknown, existing: unknown): unknown {
    if (incoming === HOOK_SECRET_MASK) {
        return existing !== undefined ? cloneValue(existing) : incoming
    }
    if (Array.isArray(incoming)) {
        return Array.isArray(existing) ? mergeArray(incoming, existing) : cloneValue(incoming)
    }
    if (isPlainObject(incoming)) {
        return isPlainObject(existing)
            ? mergeObject(incoming, existing)
            : cloneValue(incoming)
    }
    return cloneValue(incoming)
}

/**
 * 将待保存配置与已存配置合并：敏感字段掩码/空值/缺省保留原密钥，新值覆盖
 */
export function mergeHookSecrets(_type: string, incomingConfig: unknown, existingConfig: unknown): unknown {
    if (isPlainObject(incomingConfig)) {
        return isPlainObject(existingConfig)
            ? mergeObject(incomingConfig, existingConfig)
            : mergeObject(incomingConfig, {})
    }
    return mergeValue(incomingConfig, existingConfig)
}

/** 语义别名：PUT 更新时恢复被掩码/留空的已存密钥 */
export const restoreHookSecrets = mergeHookSecrets
