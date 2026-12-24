/**
 * 可选 OIDC / Auth0 第三方登录配置解析
 *
 * - 仅当 OIDC_CLIENT_ID、OIDC_CLIENT_SECRET 与 OIDC_ISSUER（或 OIDC_DISCOVERY_URL）齐备时启用；
 *   未配置或不完整时返回 null，保持仅邮箱密码登录的现状。
 * - 生产环境非本机回环地址要求 HTTPS，避免把 client secret 发送到明文端点。
 * - 公开信息（providerId/name）供登录/注册页按钮显隐，不包含任何密钥。
 */
export interface OidcProviderConfig {
    providerId: string
    displayName: string
    clientId: string
    clientSecret: string
    discoveryUrl: string
    scopes: string[]
}

export interface OidcPublicProvider {
    providerId: string
    name: string
}

const DEFAULT_SCOPES = ['openid', 'email', 'profile']
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1'])
const RESERVED_PROVIDER_IDS = new Set(['credential'])
const MAX_PROVIDER_ID_LENGTH = 64

function trimmedOrUndefined(value: string | undefined): string | undefined {
    const trimmed = value?.trim()
    return trimmed && trimmed.length > 0 ? trimmed : undefined
}

function normalizeProviderId(raw: string | undefined): string {
    const normalized = (trimmedOrUndefined(raw) ?? 'oidc')
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, '-')
        .replace(/^-+|-+$/g, '')
    return normalized || 'oidc'
}

function isValidHttpUrl(value: string): URL | null {
    try {
        const parsed = new URL(value)
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
            return null
        }
        return parsed
    } catch {
        return null
    }
}

export function resolveOidcConfig(env: NodeJS.ProcessEnv = process.env): OidcProviderConfig | null {
    const issuer = trimmedOrUndefined(env.OIDC_ISSUER)
    const explicitDiscoveryUrl = trimmedOrUndefined(env.OIDC_DISCOVERY_URL)
    const clientId = trimmedOrUndefined(env.OIDC_CLIENT_ID)
    const clientSecret = trimmedOrUndefined(env.OIDC_CLIENT_SECRET)
    if (!clientId || !clientSecret || (!issuer && !explicitDiscoveryUrl)) {
        return null
    }
    let discoveryUrl: string
    if (explicitDiscoveryUrl) {
        const parsed = isValidHttpUrl(explicitDiscoveryUrl)
        if (!parsed) {
            return null
        }
        if (env.NODE_ENV === 'production' && parsed.protocol === 'http:' && !LOCAL_HOSTS.has(parsed.hostname)) {
            return null
        }
        if (parsed.search || parsed.hash) {
            return null
        }
        discoveryUrl = parsed.toString()
    } else {
        const parsedIssuer = isValidHttpUrl(issuer ?? '')
        if (!parsedIssuer) {
            return null
        }
        if (env.NODE_ENV === 'production' && parsedIssuer.protocol === 'http:' && !LOCAL_HOSTS.has(parsedIssuer.hostname)) {
            return null
        }
        if (parsedIssuer.search || parsedIssuer.hash) {
            return null
        }
        discoveryUrl = `${parsedIssuer.toString().replace(/\/+$/u, '')}/.well-known/openid-configuration`
    }
    const providerId = normalizeProviderId(env.OIDC_PROVIDER_ID)
    if (providerId.length > MAX_PROVIDER_ID_LENGTH || RESERVED_PROVIDER_IDS.has(providerId)) {
        return null
    }
    const scopes = (trimmedOrUndefined(env.OIDC_SCOPES) ?? DEFAULT_SCOPES.join(' '))
        .split(/\s+/u)
        .map((scope) => scope.trim())
        .filter(Boolean)
    return {
        providerId,
        displayName: trimmedOrUndefined(env.OIDC_DISPLAY_NAME) ?? 'OIDC',
        clientId,
        clientSecret,
        discoveryUrl,
        scopes: scopes.length > 0 ? scopes : [...DEFAULT_SCOPES],
    }
}

/** 是否存在 OIDC 相关环境变量（用于配置不完整告警） */
export function hasAnyOidcEnv(env: NodeJS.ProcessEnv = process.env): boolean {
    return [
        env.OIDC_ISSUER,
        env.OIDC_DISCOVERY_URL,
        env.OIDC_CLIENT_ID,
        env.OIDC_CLIENT_SECRET,
        env.OIDC_PROVIDER_ID,
        env.OIDC_DISPLAY_NAME,
        env.OIDC_SCOPES,
    ].some((value) => Boolean(trimmedOrUndefined(value)))
}

/** 公开给登录/注册页的 provider 列表（不含 client secret 等敏感字段） */
export function getPublicOidcProviders(env: NodeJS.ProcessEnv = process.env): OidcPublicProvider[] {
    const config = resolveOidcConfig(env)
    if (!config) {
        return []
    }
    return [{ providerId: config.providerId, name: config.displayName }]
}
