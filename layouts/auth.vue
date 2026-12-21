<script setup lang="ts">
import { CheckCircle2, Rss } from '@lucide/vue'

const { t } = useI18n()
const localePath = useLocalePath()
</script>

<template>
    <div class="auth-shell">
        <a
            href="#auth-main"
            class="skip-link"
        >{{ t('common.skipToContent') }}</a>

        <header class="auth-header">
            <NuxtLink
                :to="localePath('/about')"
                class="auth-brand"
            >
                <span
                    class="auth-brand-mark"
                    aria-hidden="true"
                >
                    <Rss :size="18" />
                </span>
                <span>{{ t('common.appName') }}</span>
            </NuxtLink>
            <div class="auth-header-actions">
                <LayoutLanguageSwitcher />
                <LayoutThemeToggle />
            </div>
        </header>

        <main
            id="auth-main"
            class="auth-main"
            tabindex="-1"
        >
            <div class="auth-layout">
                <section class="auth-hero">
                    <p class="auth-hero-eyebrow">
                        {{ t('auth.layout.brandTitle') }}
                    </p>
                    <p class="auth-hero-title">
                        {{ t('auth.layout.heroTitle') }}
                    </p>
                    <p class="auth-hero-desc">
                        {{ t('auth.layout.heroDescription') }}
                    </p>
                    <ul class="auth-feature-list">
                        <li>
                            <CheckCircle2
                                :size="18"
                                aria-hidden="true"
                            />
                            <span>{{ t('auth.layout.featureFeeds') }}</span>
                        </li>
                        <li>
                            <CheckCircle2
                                :size="18"
                                aria-hidden="true"
                            />
                            <span>{{ t('auth.layout.featureAutomation') }}</span>
                        </li>
                        <li>
                            <CheckCircle2
                                :size="18"
                                aria-hidden="true"
                            />
                            <span>{{ t('auth.layout.featurePrivacy') }}</span>
                        </li>
                    </ul>
                    <NuxtLink
                        :to="localePath('/')"
                        class="auth-home-link"
                    >
                        {{ t('auth.layout.backHome') }}
                    </NuxtLink>
                </section>

                <div class="auth-card">
                    <slot />
                </div>
            </div>
        </main>
    </div>
</template>

<style scoped>
.auth-shell {
    display: flex;
    flex-direction: column;
    min-height: 100vh;
    min-height: 100dvh;
    background:
        radial-gradient(circle at 12% 12%, color-mix(in srgb, var(--caomei-color-primary) 14%, transparent), transparent 42%),
        var(--caomei-color-bg);
    color: var(--caomei-color-text);
}

.auth-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    padding: 0.75rem clamp(0.75rem, 3vw, 2rem);
}

.auth-brand {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    color: var(--caomei-color-text);
    font-size: 1.0625rem;
    font-weight: 700;
    text-decoration: none;
}

.auth-brand-mark {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 32px;
    height: 32px;
    border-radius: var(--caomei-radius-md);
    background-color: var(--caomei-color-primary);
    color: var(--caomei-color-primary-foreground);
}

.auth-header-actions {
    display: flex;
    align-items: center;
    gap: 0.25rem;
}

.auth-main {
    display: flex;
    flex: 1;
    align-items: center;
    justify-content: center;
    padding: 1.5rem clamp(1rem, 4vw, 2rem) 2.5rem;
}

.auth-main:focus {
    outline: none;
}

.auth-layout {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(320px, 420px);
    align-items: center;
    gap: clamp(1.5rem, 5vw, 4rem);
    width: 100%;
    max-width: 1040px;
}

.auth-hero {
    display: flex;
    flex-direction: column;
    gap: 0.875rem;
}

.auth-hero-eyebrow {
    margin: 0;
    color: var(--caomei-color-primary-text);
    font-size: var(--caomei-font-size-sm);
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
}

.auth-hero-title {
    margin: 0;
    font-size: clamp(1.75rem, 3.4vw, 2.5rem);
    font-weight: 700;
    line-height: 1.2;
}

.auth-hero-desc {
    margin: 0;
    max-width: 34rem;
    color: var(--caomei-color-text-muted);
    font-size: 1rem;
    line-height: 1.6;
}

.auth-feature-list {
    display: flex;
    flex-direction: column;
    gap: 0.625rem;
    margin: 0.5rem 0 0;
    padding: 0;
    list-style: none;
    color: var(--caomei-color-text);
    font-size: var(--caomei-font-size-md);
}

.auth-feature-list li {
    display: flex;
    align-items: center;
    gap: 0.5rem;
}

.auth-feature-list svg {
    color: var(--caomei-color-primary-text);
    flex-shrink: 0;
}

.auth-home-link {
    align-self: flex-start;
    margin-top: 0.5rem;
    color: var(--caomei-color-primary-text);
    font-size: var(--caomei-font-size-md);
    font-weight: 500;
    text-decoration: underline;
    text-underline-offset: 3px;
}

.auth-card {
    width: 100%;
    padding: clamp(1.25rem, 3vw, 2rem);
    background-color: var(--caomei-color-bg);
    border: 1px solid var(--caomei-color-border);
    border-radius: var(--caomei-radius-lg);
    box-shadow: var(--caomei-shadow-md);
}

@media (width <= 860px) {
    .auth-layout {
        grid-template-columns: minmax(0, 1fr);
        gap: 1.5rem;
        max-width: 460px;
    }

    .auth-hero {
        gap: 0.5rem;
    }

    .auth-feature-list,
    .auth-home-link {
        display: none;
    }

    .auth-hero-title {
        font-size: 1.5rem;
    }

    .auth-hero-desc {
        font-size: var(--caomei-font-size-md);
    }
}

@media (width <= 640px) {
    .auth-main {
        align-items: flex-start;
        padding-top: 1rem;
    }

    .auth-card {
        padding: 1.125rem;
    }
}
</style>
