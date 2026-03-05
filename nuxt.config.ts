// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
    compatibilityDate: '2025-03-15',
    devtools: { enabled: true },

    modules: [
        '@nuxt/eslint',
    ],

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
