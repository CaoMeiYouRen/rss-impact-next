// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
    compatibilityDate: '2025-03-15',
    devtools: { enabled: true },

    modules: [
        '@nuxt/eslint',
        'caomei-ui/nuxt',
    ],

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
        experimental: {
            tasks: true,
        },
        // rss-fetch 每 5 分钟轮询一次，按订阅源 cron 频率筛选到期项（对齐旧版 RssCron）
        scheduledTasks: {
            '*/5 * * * *': ['rss-fetch'],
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
        typescript: {
            tsConfig: {
                compilerOptions: {
                    experimentalDecorators: true,
                    emitDecoratorMetadata: true,
                    strictPropertyInitialization: false,
                    useDefineForClassFields: false,
                    skipLibCheck: true,
                    esModuleInterop: true,
                },
            },
        },
    },
})
