import { defineEventHandler } from 'h3'
import { setClientIpHeader } from '@/server/utils/client-ip'

/**
 * 在每个请求上覆盖写入内部可信客户端 IP 头：
 * - API 请求供 Better-Auth/限流使用；
 * - 页面 SSR 请求供 composables/use-auth.ts 转发给内部 get-session 请求，避免共享 unknown 限流桶。
 * 客户端自行传入的同名头会被覆盖，避免伪造 X-Forwarded-For 绕过限流。
 */
export default defineEventHandler((event) => {
    setClientIpHeader(event)
})
