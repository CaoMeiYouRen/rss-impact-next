/**
 * 旧版环境变量兼容映射（仅在对应新变量未设置时生效，新变量始终优先）。
 *
 * - DATABASE_HOST/PORT/USERNAME/PASSWORD/DATABASE → DB_HOST/PORT/USER/PASSWORD/NAME
 * - SESSION_SECRET → BETTER_AUTH_SECRET
 * - BASE_URL → BETTER_AUTH_URL
 * - ENABLE_REGISTER → DISABLE_REGISTRATION（语义反转：ENABLE_REGISTER=true → DISABLE_REGISTRATION=false）
 * - AUTH0_ISSUER_BASE_URL / AUTH0_CLIENT_ID / AUTH0_SECRET → OIDC_*（旧 AUTH0_BASE_URL 是应用地址，不映射为 issuer；
 *   仅在实际映射旧 Auth0 凭据且新 OIDC 配置不完整时默认 providerId=auth0 以匹配迁移账号）
 *
 * 不记录、不打印任何取值；旧 ADMIN_EMAIL/ADMIN_PASSWORD、accessToken 不映射（见 docs/usage.md 迁移说明）。
 */

function nonEmpty(value: string | undefined): string | undefined {
    const trimmed = value?.trim()
    return trimmed && trimmed.length > 0 ? trimmed : undefined
}

export function resolveLegacyEnvAliases(env: NodeJS.ProcessEnv = process.env): Record<string, string> {
    const aliases: Record<string, string> = {}
    const setIfMissing = (newKey: string, value: string | undefined): void => {
        if (!nonEmpty(env[newKey]) && value !== undefined) {
            aliases[newKey] = value
        }
    }
    setIfMissing('DB_HOST', nonEmpty(env.DATABASE_HOST))
    setIfMissing('DB_PORT', nonEmpty(env.DATABASE_PORT))
    setIfMissing('DB_USER', nonEmpty(env.DATABASE_USERNAME))
    setIfMissing('DB_PASSWORD', nonEmpty(env.DATABASE_PASSWORD))
    setIfMissing('DB_NAME', nonEmpty(env.DATABASE_DATABASE))
    setIfMissing('DB_SSL', nonEmpty(env.DATABASE_SSL))
    setIfMissing('BETTER_AUTH_SECRET', nonEmpty(env.SESSION_SECRET))
    setIfMissing('BETTER_AUTH_URL', nonEmpty(env.BASE_URL))

    const enableRegister = nonEmpty(env.ENABLE_REGISTER)?.toLowerCase()
    if (!nonEmpty(env.DISABLE_REGISTRATION) && (enableRegister === 'true' || enableRegister === 'false')) {
        aliases.DISABLE_REGISTRATION = enableRegister === 'true' ? 'false' : 'true'
    }

    const auth0Issuer = nonEmpty(env.AUTH0_ISSUER_BASE_URL)
    const auth0ClientId = nonEmpty(env.AUTH0_CLIENT_ID)
    const auth0Secret = nonEmpty(env.AUTH0_SECRET)
    if (auth0Issuer || auth0ClientId || auth0Secret) {
        if (!nonEmpty(env.OIDC_ISSUER) && !nonEmpty(env.OIDC_DISCOVERY_URL)) {
            setIfMissing('OIDC_ISSUER', auth0Issuer)
        }
        setIfMissing('OIDC_CLIENT_ID', auth0ClientId)
        setIfMissing('OIDC_CLIENT_SECRET', auth0Secret)
        const hasExplicitNewIssuer = Boolean(nonEmpty(env.OIDC_ISSUER) ?? nonEmpty(env.OIDC_DISCOVERY_URL))
        if (!hasExplicitNewIssuer) {
            setIfMissing('OIDC_PROVIDER_ID', 'auth0')
            setIfMissing('OIDC_DISPLAY_NAME', 'Auth0')
        }
    }
    return aliases
}

/** 将旧版环境变量别名写入目标 env（不覆盖已存在的新变量），返回已应用的变量名列表 */
export function applyLegacyEnvAliases(env: NodeJS.ProcessEnv = process.env): string[] {
    const aliases = resolveLegacyEnvAliases(env)
    const applied: string[] = []
    for (const [key, value] of Object.entries(aliases)) {
        if (!nonEmpty(env[key])) {
            env[key] = value
            applied.push(key)
        }
    }
    return applied
}
