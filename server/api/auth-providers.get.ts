import { defineEventHandler } from 'h3'
import { successResponse } from '@/server/utils/api-response'
import { getPublicOidcProviders } from '@/server/utils/oidc'
import { applyLegacyEnvAliases } from '@/server/utils/env-compat'

/** 公开的第三方登录方式列表（仅 providerId 与展示名；未配置时为空数组） */
export default defineEventHandler(() => {
    applyLegacyEnvAliases()
    return successResponse({ providers: getPublicOidcProviders() }, '查询成功')
})
