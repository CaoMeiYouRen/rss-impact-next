<script setup lang="ts">
import { UserPlus } from '@lucide/vue'
import { resolveSafeRedirect } from '~/utils/shared/redirect'
import { useAuth } from '~/composables/use-auth'
import { getAuthErrorKey } from '~/lib/auth-errors'

definePageMeta({ layout: 'auth' })

const { t } = useI18n()
const localePath = useLocalePath()
const route = useRoute()
const { signUp } = useAuth()
const toast = useToast()

const name = ref('')
const email = ref('')
const password = ref('')
const confirmPassword = ref('')
const submitting = ref(false)
const formErrorKey = ref<string | null>(null)

const formError = computed(() => (formErrorKey.value ? t(formErrorKey.value) : ''))

const redirectQuery = computed(() => (typeof route.query.redirect === 'string' ? route.query.redirect : ''))
const loginLink = computed(() => ({
    path: localePath('/login'),
    query: redirectQuery.value ? { redirect: redirectQuery.value } : undefined,
}))

function validateName(value: unknown): string {
    const text = typeof value === 'string' ? value.trim() : ''
    if (!text) {
        return t('auth.validation.nameRequired')
    }
    if (text.length > 100) {
        return t('auth.validation.nameTooLong')
    }
    return ''
}

function validateEmail(value: unknown): string {
    const text = typeof value === 'string' ? value.trim() : ''
    if (!text) {
        return t('auth.validation.emailRequired')
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) {
        return t('auth.validation.emailInvalid')
    }
    return ''
}

function validatePassword(value: unknown): string {
    const text = typeof value === 'string' ? value : ''
    if (!text) {
        return t('auth.validation.passwordRequired')
    }
    if (text.length < 8) {
        return t('auth.validation.passwordTooShort')
    }
    if (text.length > 128) {
        return t('auth.validation.passwordTooLong')
    }
    return ''
}

function validateConfirmPassword(value: unknown, values: Record<string, unknown>): string {
    const text = typeof value === 'string' ? value : ''
    if (!text) {
        return t('auth.validation.confirmPasswordRequired')
    }
    const expected = typeof values.password === 'string' ? values.password : ''
    return text === expected ? '' : t('auth.validation.confirmPasswordMismatch')
}

function getSafeRedirect(): string {
    return resolveSafeRedirect(redirectQuery.value, localePath('/'))
}

async function onSubmit(): Promise<void> {
    if (submitting.value) {
        return
    }
    submitting.value = true
    formErrorKey.value = null

    const result = await signUp(email.value.trim(), password.value, name.value.trim())
    submitting.value = false

    if (result.error) {
        formErrorKey.value = getAuthErrorKey(result.error)
        return
    }

    toast.success(t('auth.register.success'))
    await navigateTo(getSafeRedirect())
}

useHead(() => ({
    title: `${t('auth.register.title')} - ${t('app.title')}`,
}))
</script>

<template>
    <section class="auth-form">
        <header class="auth-form-header">
            <h1>{{ t('auth.register.title') }}</h1>
            <p>{{ t('auth.register.subtitle') }}</p>
        </header>

        <CaomeiMessage
            v-if="formError"
            tone="danger"
            role="alert"
            :title="t('auth.errors.title')"
            :description="formError"
        />

        <CaomeiForm
            novalidate
            @submit="onSubmit"
        >
            <CaomeiFormItem
                :label="t('auth.register.nameLabel')"
                name="name"
                :model-value="name"
                :validate="validateName"
                required
            >
                <template #default="field">
                    <CaomeiInput
                        :id="field.id"
                        v-model="name"
                        :name="field.name"
                        type="text"
                        autocomplete="name"
                        :placeholder="t('auth.register.namePlaceholder')"
                        :invalid="field.invalid"
                        :aria-labelledby="field['aria-labelledby']"
                        :aria-describedby="field['aria-describedby']"
                        :aria-required="field['aria-required']"
                    />
                </template>
            </CaomeiFormItem>

            <CaomeiFormItem
                :label="t('auth.register.emailLabel')"
                name="email"
                :model-value="email"
                :validate="validateEmail"
                required
            >
                <template #default="field">
                    <CaomeiInput
                        :id="field.id"
                        v-model="email"
                        :name="field.name"
                        type="email"
                        autocomplete="email"
                        :placeholder="t('auth.register.emailPlaceholder')"
                        :invalid="field.invalid"
                        :aria-labelledby="field['aria-labelledby']"
                        :aria-describedby="field['aria-describedby']"
                        :aria-required="field['aria-required']"
                    />
                </template>
            </CaomeiFormItem>

            <CaomeiFormItem
                :label="t('auth.register.passwordLabel')"
                name="password"
                :hint="t('auth.register.passwordHint')"
                :model-value="password"
                :validate="validatePassword"
                required
            >
                <template #default="field">
                    <CaomeiPassword
                        :id="field.id"
                        v-model="password"
                        :name="field.name"
                        autocomplete="new-password"
                        :placeholder="t('auth.register.passwordPlaceholder')"
                        :invalid="field.invalid"
                        :aria-labelledby="field['aria-labelledby']"
                        :aria-describedby="field['aria-describedby']"
                        :aria-required="field['aria-required']"
                        feedback
                    />
                </template>
            </CaomeiFormItem>

            <CaomeiFormItem
                :label="t('auth.register.confirmPasswordLabel')"
                name="confirmPassword"
                :model-value="confirmPassword"
                :validate="validateConfirmPassword"
                required
            >
                <template #default="field">
                    <CaomeiPassword
                        :id="field.id"
                        v-model="confirmPassword"
                        :name="field.name"
                        autocomplete="new-password"
                        :placeholder="t('auth.register.confirmPasswordPlaceholder')"
                        :invalid="field.invalid"
                        :aria-labelledby="field['aria-labelledby']"
                        :aria-describedby="field['aria-describedby']"
                        :aria-required="field['aria-required']"
                        :feedback="false"
                    />
                </template>
            </CaomeiFormItem>

            <CaomeiButton
                type="submit"
                variant="primary"
                block
                :loading="submitting"
                :disabled="submitting"
            >
                <template #icon>
                    <UserPlus aria-hidden="true" />
                </template>
                {{ submitting ? t('auth.register.submitting') : t('auth.register.submit') }}
            </CaomeiButton>
        </CaomeiForm>

        <p class="auth-switch">
            {{ t('auth.register.hasAccount') }}
            <NuxtLink :to="loginLink">
                {{ t('auth.register.loginLink') }}
            </NuxtLink>
        </p>
    </section>
</template>

<style scoped>
.auth-form {
    display: flex;
    flex-direction: column;
    gap: 1.25rem;
}

.auth-form-header {
    display: flex;
    flex-direction: column;
    gap: 0.375rem;
}

.auth-form-header h1 {
    margin: 0;
    font-size: 1.625rem;
    font-weight: 700;
    line-height: 1.25;
}

.auth-form-header p {
    margin: 0;
    color: var(--caomei-color-text-muted);
    font-size: var(--caomei-font-size-md);
    line-height: 1.5;
}

.auth-switch {
    margin: 0;
    color: var(--caomei-color-text-muted);
    font-size: var(--caomei-font-size-md);
    text-align: center;
}

.auth-switch a {
    color: var(--caomei-color-primary-text);
    font-weight: 600;
    text-decoration: underline;
    text-underline-offset: 3px;
}
</style>
