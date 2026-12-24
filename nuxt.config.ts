import { DEFAULT_LOCALE, ENABLED_LOCALES, LOCALE_COOKIE_KEY } from './i18n/config/locale-registry'

// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
    compatibilityDate: '2025-03-15',
    devtools: { enabled: process.env.NODE_ENV === 'development' },

    modules: [
        '@nuxt/eslint',
        'caomei-ui/nuxt',
        '@nuxtjs/i18n',
    ],

    i18n: {
        strategy: 'prefix_except_default',
        defaultLocale: DEFAULT_LOCALE,
        locales: ENABLED_LOCALES.map((locale) => ({
            code: locale.code,
            name: locale.nativeName,
            language: locale.code,
            dir: locale.dir,
            files: locale.files,
        })),
        detectBrowserLanguage: {
            useCookie: true,
            cookieKey: LOCALE_COOKIE_KEY,
            redirectOn: 'root',
            alwaysRedirect: false,
        },
    },

    caomeiUI: {
        prefix: 'Caomei',
        darkMode: 'class',
        injectStyles: true,
        theme: {
            primary: '#10b981',
            'primary-foreground': '#0b0b0d',
            'primary-solid': '#10b981',
        },
    },

    eslint: {
        config: {
            standalone: false,
        },
    },

    typescript: {
        typeCheck: false,
        serverTsConfig: {
            compilerOptions: {
                experimentalDecorators: true,
                emitDecoratorMetadata: true,
                strictPropertyInitialization: false,
                useDefineForClassFields: false,
                skipLibCheck: true,
                esModuleInterop: true,
            },
        },
        tsConfig: {
            compilerOptions: {
                experimentalDecorators: true,
                emitDecoratorMetadata: true,
                strictPropertyInitialization: false,
                useDefineForClassFields: false,
                skipLibCheck: true,
            },
        },
    },

    nitro: {
        errorHandler: '~/server/error-handler',
        experimental: {
            tasks: true,
        },
        // rss-fetch 每 5 分钟轮询一次，按订阅源 cron 频率筛选到期项（对齐旧版 RssCron）
        // hook-retention 每日 04:00 清理超过 LOG_SAVE_DAYS 的 Hook 日志
        // daily-count 每日 01:00 统计前一天的计数（对齐旧版 dailyCountTimer）
        scheduledTasks: {
            '*/5 * * * *': ['rss-fetch'],
            '0 1 * * *': ['daily-count'],
            '0 4 * * *': ['hook-retention'],
        },
        esbuild: {
            options: {
                target: 'esnext',
                tsconfigRaw: {
                    compilerOptions: {
                        experimentalDecorators: true,
                        useDefineForClassFields: false,
                    },
                },
            },
        },
    },
})
