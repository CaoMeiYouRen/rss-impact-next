<script setup lang="ts">
const { t } = useI18n()

useHead(() => ({
    title: `${t('app.about.title')} - ${t('app.title')}`,
}))
</script>

<template>
    <div class="about-page">
        <h1>{{ t('app.about.title') }}</h1>
        <p>{{ t('app.about.description') }}</p>
    </div>
</template>

<style scoped>
.about-page {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    max-width: 720px;
    margin: 0 auto;
}

.about-page h1 {
    margin: 0;
    font-size: clamp(1.5rem, 3vw, 2rem);
    font-weight: 700;
    line-height: 1.25;
}

.about-page p {
    margin: 0;
    color: var(--caomei-color-text-muted);
    font-size: var(--caomei-font-size-lg);
    line-height: 1.6;
}
</style>
