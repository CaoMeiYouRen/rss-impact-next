/**
 * 资源状态共享常量
 */

export const RESOURCE_STATUSES = ['success', 'fail', 'skip', 'unknown'] as const

export type ResourceStatus = (typeof RESOURCE_STATUSES)[number]
