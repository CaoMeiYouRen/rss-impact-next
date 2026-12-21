import { computed, type Ref } from 'vue'
import {
    LEGACY_THEME_STORAGE_KEY,
    THEME_COOKIE_KEY,
    THEME_STORAGE_KEY,
    applyThemeToElement,
    normalizeThemeMode,
    resolveThemeIsDark,
    type ThemeMode,
} from '@/utils/shared/theme'

export type { ThemeMode }

interface UseThemeReturn {
    mode: Ref<ThemeMode>
    isDark: Ref<boolean>
    initTheme: () => void
    toggleTheme: () => void
    setMode: (mode: ThemeMode) => void
    /** 兼容旧二态调用 */
    setTheme: (dark: boolean) => void
}

const isBrowser = (): boolean => typeof window !== 'undefined' && typeof document !== 'undefined'

function persistTheme(mode: ThemeMode): void {
    if (typeof window === 'undefined') {
        return
    }
    try {
        window.localStorage.setItem(THEME_STORAGE_KEY, mode)
    } catch {
        // localStorage 不可用（隐私模式等）时忽略，cookie 仍生效
    }
}

function readStoredTheme(): ThemeMode | null {
    if (typeof window === 'undefined') {
        return null
    }
    try {
        const stored = window.localStorage.getItem(THEME_STORAGE_KEY) ?? window.localStorage.getItem(LEGACY_THEME_STORAGE_KEY)
        if (stored === 'light' || stored === 'dark' || stored === 'system') {
            return stored
        }
    } catch {
        // ignore
    }
    return null
}

/**
 * 应用主题状态（唯一事实源）：light / dark / system 三态。
 *
 * - 持久化：cookie `ri-theme`（SSR 可读）+ localStorage `ri-theme` 兜底；
 * - 首帧：由 `getThemeInitScript()` 在 hydration 前写入 `<html>` class，避免 FOUC；
 * - 系统模式：监听 `prefers-color-scheme`，通过 `data-scheme="auto"` 与 `.dark` 同步；
 * - 命名保持 `useAppTheme`，避免与 caomei-ui 自动导入的 `useTheme` 冲突。
 */
export function useAppTheme(): UseThemeReturn {
    const cookie = useCookie<ThemeMode>(THEME_COOKIE_KEY, {
        path: '/',
        sameSite: 'lax',
        maxAge: 60 * 60 * 24 * 365,
    })
    const systemDark = useState<boolean>('ri-theme-system-dark', () => false)

    const mode = computed<ThemeMode>({
        get: () => normalizeThemeMode(cookie.value),
        set: (value) => {
            const normalized = normalizeThemeMode(value)
            cookie.value = normalized
            persistTheme(normalized)
        },
    })

    const isDark = computed(() => resolveThemeIsDark(mode.value, systemDark.value))

    const apply = (): void => {
        if (!isBrowser()) {
            return
        }
        applyThemeToElement(document.documentElement, mode.value, systemDark.value)
    }

    let mediaQuery: MediaQueryList | null = null
    let initialized = false

    const handleSystemChange = (event: MediaQueryListEvent | MediaQueryList): void => {
        systemDark.value = event.matches
        apply()
    }

    const setMode = (next: ThemeMode): void => {
        const normalized = normalizeThemeMode(next)
        cookie.value = normalized
        persistTheme(normalized)
        if (normalized === 'system' && mediaQuery) {
            systemDark.value = mediaQuery.matches
        }
        apply()
    }

    const toggleTheme = (): void => {
        setMode(isDark.value ? 'light' : 'dark')
    }

    const setTheme = (dark: boolean): void => {
        setMode(dark ? 'dark' : 'light')
    }

    const initTheme = (): void => {
        if (!isBrowser() || initialized) {
            return
        }
        initialized = true

        // 迁移旧版 localStorage 偏好（cookie 尚不存在时）
        if (!cookie.value) {
            const stored = readStoredTheme()
            if (stored) {
                cookie.value = stored
            }
        }

        mediaQuery = window.matchMedia('(prefers-color-scheme: dark)')
        systemDark.value = mediaQuery.matches
        mediaQuery.addEventListener('change', handleSystemChange)
        apply()
    }

    return {
        mode,
        isDark,
        initTheme,
        toggleTheme,
        setMode,
        setTheme,
    }
}
