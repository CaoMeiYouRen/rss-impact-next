import { useAppTheme } from '@/composables/use-theme'

/**
 * 客户端主题初始化：在首帧内联脚本之后接管系统偏好监听与主题状态同步。
 */
export default defineNuxtPlugin(() => {
    const { initTheme } = useAppTheme()
    initTheme()
})
