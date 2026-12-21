import { validateConfig } from '@/server/utils/config'

// 模块加载时执行配置校验，确保生产环境配置错误在服务监听前 fail-fast
validateConfig()

export default defineNitroPlugin(() => undefined)
