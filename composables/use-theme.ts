import type { Ref } from 'vue'

interface UseThemeReturn {
    isDark: Ref<boolean>
    initTheme: () => void
    toggleTheme: () => void
    setTheme: (dark: boolean) => void
}

/**
 * 主题切换 Composable
 */
export function useAppTheme(): UseThemeReturn {
    const isDark = useState('theme-dark', () => false)

    // 初始化主题
    const initTheme = () => {
        if (import.meta.client) {
            const savedTheme = localStorage.getItem('theme')
            if (savedTheme === 'dark') {
                isDark.value = true
                document.documentElement.classList.add('dark')
            } else if (savedTheme === 'light') {
                isDark.value = false
                document.documentElement.classList.remove('dark')
            } else {
                // 跟随系统
                isDark.value = window.matchMedia('(prefers-color-scheme: dark)').matches
                if (isDark.value) {
                    document.documentElement.classList.add('dark')
                }
            }
        }
    }

    // 切换主题
    const toggleTheme = () => {
        isDark.value = !isDark.value
        if (import.meta.client) {
            if (isDark.value) {
                document.documentElement.classList.add('dark')
                localStorage.setItem('theme', 'dark')
            } else {
                document.documentElement.classList.remove('dark')
                localStorage.setItem('theme', 'light')
            }
        }
    }

    // 设置主题
    const setTheme = (dark: boolean) => {
        isDark.value = dark
        if (import.meta.client) {
            if (dark) {
                document.documentElement.classList.add('dark')
                localStorage.setItem('theme', 'dark')
            } else {
                document.documentElement.classList.remove('dark')
                localStorage.setItem('theme', 'light')
            }
        }
    }

    return {
        isDark,
        initTheme,
        toggleTheme,
        setTheme,
    }
}
