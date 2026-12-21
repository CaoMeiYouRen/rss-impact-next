// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import {
    THEME_COOKIE_KEY,
    THEME_STORAGE_KEY,
    applyThemeToElement,
    getThemeInitScript,
    normalizeThemeMode,
    resolveThemeIsDark,
} from '@/utils/shared/theme'

const cookieRef = ref<string | undefined>(undefined)
const stateMap = new Map<string, ReturnType<typeof ref>>()

function createMemoryStorage() {
    const store = new Map<string, string>()
    return {
        getItem: (key: string): string | null => store.get(key) ?? null,
        setItem: (key: string, value: string): void => {
            store.set(key, String(value))
        },
        removeItem: (key: string): void => {
            store.delete(key)
        },
        clear: (): void => {
            store.clear()
        },
    }
}

const storage = createMemoryStorage()

function mockMatchMedia(matches: boolean) {
    const listeners: ((event: { matches: boolean }) => void)[] = []
    const mediaQuery = {
        matches,
        media: '(prefers-color-scheme: dark)',
        addEventListener: vi.fn((_event: string, listener: (event: { matches: boolean }) => void) => {
            listeners.push(listener)
        }),
        removeEventListener: vi.fn(),
    }
    vi.stubGlobal('matchMedia', vi.fn(() => mediaQuery))
    return {
        mediaQuery,
        emit(nextMatches: boolean) {
            mediaQuery.matches = nextMatches
            listeners.forEach((listener) => listener({ matches: nextMatches }))
        },
    }
}

beforeEach(() => {
    cookieRef.value = undefined
    stateMap.clear()
    storage.clear()
    // Node 26 的全局 localStorage 在未提供 --localstorage-file 时不可用，测试用内存 storage 显式注入 window
    Object.defineProperty(window, 'localStorage', { configurable: true, value: storage })
    document.documentElement.className = ''
    document.documentElement.removeAttribute('data-scheme')
    document.documentElement.style.colorScheme = ''

    vi.stubGlobal('useCookie', vi.fn(() => cookieRef))
    vi.stubGlobal('useState', vi.fn((key: string, init?: () => unknown) => {
        if (!stateMap.has(key)) {
            stateMap.set(key, ref(init ? init() : undefined))
        }
        return stateMap.get(key)!
    }))
})

afterEach(() => {
    vi.unstubAllGlobals()
})

describe('theme pure helpers', () => {
    it('归一化主题模式并计算生效暗色', () => {
        expect(normalizeThemeMode('dark')).toBe('dark')
        expect(normalizeThemeMode('light')).toBe('light')
        expect(normalizeThemeMode('system')).toBe('system')
        expect(normalizeThemeMode('invalid')).toBe('system')
        expect(normalizeThemeMode(undefined)).toBe('system')
        expect(resolveThemeIsDark('dark', false)).toBe(true)
        expect(resolveThemeIsDark('light', true)).toBe(false)
        expect(resolveThemeIsDark('system', true)).toBe(true)
        expect(resolveThemeIsDark('system', false)).toBe(false)
    })

    it('应用主题到 html 元素', () => {
        const root = document.documentElement

        applyThemeToElement(root, 'light', true)
        expect(root.classList.contains('dark')).toBe(false)
        expect(root.classList.contains('light')).toBe(true)
        expect(root.hasAttribute('data-scheme')).toBe(false)
        expect(root.style.colorScheme).toBe('light')

        applyThemeToElement(root, 'dark', false)
        expect(root.classList.contains('dark')).toBe(true)
        expect(root.classList.contains('light')).toBe(false)
        expect(root.hasAttribute('data-scheme')).toBe(false)
        expect(root.style.colorScheme).toBe('dark')

        applyThemeToElement(root, 'system', true)
        expect(root.classList.contains('dark')).toBe(true)
        expect(root.classList.contains('light')).toBe(false)
        expect(root.getAttribute('data-scheme')).toBe('auto')
        expect(root.style.colorScheme).toBe('dark')

        applyThemeToElement(root, 'system', false)
        expect(root.classList.contains('dark')).toBe(false)
        expect(root.getAttribute('data-scheme')).toBe('auto')
        expect(root.style.colorScheme).toBe('light')
    })

    it('首帧脚本语法有效并包含主题键', () => {
        const script = getThemeInitScript()
        expect(script).toContain(THEME_COOKIE_KEY)
        expect(script).toContain(THEME_STORAGE_KEY)
        // 仅校验生成的内联脚本可解析为合法函数体
        // eslint-disable-next-line @typescript-eslint/no-implied-eval
        expect(() => new Function(script)).not.toThrow()
    })
})

describe('useAppTheme', () => {
    it('三态切换、持久化与系统偏好监听', async () => {
        const media = mockMatchMedia(true)
        const { useAppTheme } = await import('@/composables/use-theme')
        const { mode, isDark, setMode, toggleTheme, initTheme, setTheme } = useAppTheme()

        expect(mode.value).toBe('system')
        expect(isDark.value).toBe(false)

        initTheme()
        expect(isDark.value).toBe(true)
        expect(document.documentElement.classList.contains('dark')).toBe(true)
        expect(document.documentElement.getAttribute('data-scheme')).toBe('auto')

        media.emit(false)
        expect(isDark.value).toBe(false)
        expect(document.documentElement.classList.contains('dark')).toBe(false)

        setMode('dark')
        expect(cookieRef.value).toBe('dark')
        expect(storage.getItem(THEME_STORAGE_KEY)).toBe('dark')
        expect(document.documentElement.classList.contains('dark')).toBe(true)
        expect(document.documentElement.style.colorScheme).toBe('dark')

        toggleTheme()
        expect(mode.value).toBe('light')
        expect(cookieRef.value).toBe('light')
        expect(document.documentElement.classList.contains('light')).toBe(true)

        setTheme(true)
        expect(mode.value).toBe('dark')

        setMode('system')
        expect(cookieRef.value).toBe('system')
        expect(document.documentElement.getAttribute('data-scheme')).toBe('auto')
        expect(document.documentElement.style.colorScheme).toBe('light')
    })

    it('SSR 初始状态从 cookie 读取主题模式', async () => {
        cookieRef.value = 'dark'
        const { useAppTheme } = await import('@/composables/use-theme')
        const { mode, isDark } = useAppTheme()
        expect(mode.value).toBe('dark')
        expect(isDark.value).toBe(true)

        cookieRef.value = 'light'
        expect(mode.value).toBe('light')
        expect(isDark.value).toBe(false)
    })

    it('从旧版 localStorage 迁移主题偏好', async () => {
        mockMatchMedia(false)
        storage.setItem('theme', 'dark')
        const { useAppTheme } = await import('@/composables/use-theme')
        const { mode, initTheme } = useAppTheme()

        initTheme()
        expect(mode.value).toBe('dark')
        expect(cookieRef.value).toBe('dark')
        expect(document.documentElement.classList.contains('dark')).toBe(true)
    })
})
