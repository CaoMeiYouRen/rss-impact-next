<script setup lang="ts">
import { authClient } from '@/lib/auth-client'
import { useAuth } from '~/composables/use-auth'

const { t } = useI18n()
const { user, isAdmin, refresh } = useAuth()
const toast = useToast()

const nameInput = ref('')
const savingProfile = ref(false)
const profileError = ref('')
const currentPassword = ref('')
const newPassword = ref('')
const confirmPassword = ref('')
const saving = ref(false)

const displayName = computed(() => user.value?.name?.trim() || user.value?.email || t('app.home.guest'))
const roleLabel = computed(() => (isAdmin.value ? t('app.home.roleAdmin') : t('app.home.roleUser')))

watch(user, (value) => {
    nameInput.value = value?.name ?? ''
}, { immediate: true })

function validateDisplayName(value: unknown): string {
    const text = typeof value === 'string' ? value.trim() : ''
    if (!text) {
        return t('personal.displayNameRequired')
    }
    if (text.length > 100) {
        return t('personal.displayNameTooLong')
    }
    return ''
}

function extractErrorMessage(error: unknown, fallback: string): string {
    const message = (error as { data?: { message?: string } })?.data?.message
    return typeof message === 'string' && message ? message : fallback
}

async function onSaveProfile(): Promise<void> {
    if (savingProfile.value) {
        return
    }
    const validation = validateDisplayName(nameInput.value)
    if (validation) {
        profileError.value = validation
        return
    }
    profileError.value = ''
    savingProfile.value = true
    try {
        await $fetch('/api/profile', {
            method: 'PUT',
            body: { name: nameInput.value.trim() },
        })
        await refresh()
        toast.success(t('personal.profileSaved'))
    } catch (error: unknown) {
        const message = extractErrorMessage(error, t('personal.profileSaveFailed'))
        profileError.value = message
        toast.danger({ title: t('personal.profileSaveFailed'), description: message })
    } finally {
        savingProfile.value = false
    }
}

function validateCurrent(value: unknown): string {
    return typeof value === 'string' && value ? '' : t('personal.passwordRequired')
}

function validateNew(value: unknown): string {
    const text = typeof value === 'string' ? value : ''
    if (!text) {
        return t('personal.newPasswordRequired')
    }
    if (text.length < 8) {
        return t('personal.passwordTooShort')
    }
    return ''
}

function validateConfirm(value: unknown, values: Record<string, unknown>): string {
    const expected = typeof values.newPassword === 'string' ? values.newPassword : ''
    return value === expected ? '' : t('personal.passwordMismatch')
}

async function onChangePassword(): Promise<void> {
    if (saving.value) {
        return
    }
    saving.value = true
    try {
        const result = await authClient.changePassword({
            currentPassword: currentPassword.value,
            newPassword: newPassword.value,
            revokeOtherSessions: true,
        })
        if (result.error) {
            toast.danger({ title: t('personal.passwordFailed'), description: t('errors.generic') })
            return
        }
        toast.success(t('personal.passwordChanged'))
        currentPassword.value = ''
        newPassword.value = ''
        confirmPassword.value = ''
    } catch {
        toast.danger({ title: t('personal.passwordFailed') })
    } finally {
        saving.value = false
    }
}

useHead(() => ({ title: `${t('personal.title')} - ${t('app.title')}` }))
</script>

<template>
    <div class="page">
        <header class="page-heading">
            <h1>{{ t('personal.title') }}</h1>
            <p>{{ t('personal.subtitle') }}</p>
        </header>

        <CaomeiCard as="section" :title="t('app.home.currentUser')">
            <dl class="meta">
                <div><dt>{{ t('personal.nameLabel') }}</dt><dd>{{ displayName }}</dd></div>
                <div><dt>{{ t('personal.emailLabel') }}</dt><dd>{{ user?.email ?? '—' }}</dd></div>
                <div><dt>{{ t('personal.roleLabel') }}</dt><dd>{{ roleLabel }}</dd></div>
            </dl>
        </CaomeiCard>

        <CaomeiCard as="section" :title="t('personal.profileTitle')">
            <CaomeiForm
                novalidate
                class="form"
                @submit="onSaveProfile"
            >
                <CaomeiMessage
                    v-if="profileError"
                    tone="danger"
                    role="alert"
                    :description="profileError"
                />
                <CaomeiFormItem
                    :label="t('personal.displayNameLabel')"
                    name="displayName"
                    :model-value="nameInput"
                    :validate="validateDisplayName"
                    required
                >
                    <template #default="field">
                        <CaomeiInput
                            :id="field.id"
                            v-model="nameInput"
                            :name="field.name"
                            :placeholder="t('personal.displayNamePlaceholder')"
                            :invalid="field.invalid"
                            :aria-labelledby="field['aria-labelledby']"
                            :aria-describedby="field['aria-describedby']"
                            :aria-required="field['aria-required']"
                        />
                    </template>
                </CaomeiFormItem>
                <CaomeiButton
                    type="submit"
                    variant="primary"
                    :loading="savingProfile"
                    :disabled="savingProfile"
                >
                    {{ savingProfile ? t('actions.saving') : t('actions.save') }}
                </CaomeiButton>
            </CaomeiForm>
        </CaomeiCard>

        <CaomeiCard as="section" :title="t('personal.changePasswordTitle')">
            <CaomeiForm
                novalidate
                class="form"
                @submit="onChangePassword"
            >
                <CaomeiFormItem
                    :label="t('personal.currentPassword')"
                    name="currentPassword"
                    :model-value="currentPassword"
                    :validate="validateCurrent"
                    required
                >
                    <template #default="field">
                        <CaomeiPassword
                            :id="field.id"
                            v-model="currentPassword"
                            :name="field.name"
                            autocomplete="current-password"
                            :invalid="field.invalid"
                            :aria-labelledby="field['aria-labelledby']"
                            :aria-describedby="field['aria-describedby']"
                            :aria-required="field['aria-required']"
                            :feedback="false"
                        />
                    </template>
                </CaomeiFormItem>
                <CaomeiFormItem
                    :label="t('personal.newPassword')"
                    name="newPassword"
                    :model-value="newPassword"
                    :validate="validateNew"
                    required
                >
                    <template #default="field">
                        <CaomeiPassword
                            :id="field.id"
                            v-model="newPassword"
                            :name="field.name"
                            autocomplete="new-password"
                            :invalid="field.invalid"
                            :aria-labelledby="field['aria-labelledby']"
                            :aria-describedby="field['aria-describedby']"
                            :aria-required="field['aria-required']"
                            :feedback="false"
                        />
                    </template>
                </CaomeiFormItem>
                <CaomeiFormItem
                    :label="t('personal.confirmPassword')"
                    name="confirmPassword"
                    :model-value="confirmPassword"
                    :validate="validateConfirm"
                    required
                >
                    <template #default="field">
                        <CaomeiPassword
                            :id="field.id"
                            v-model="confirmPassword"
                            :name="field.name"
                            autocomplete="new-password"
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
                    :loading="saving"
                    :disabled="saving"
                >
                    {{ saving ? t('actions.saving') : t('personal.changePasswordTitle') }}
                </CaomeiButton>
            </CaomeiForm>
        </CaomeiCard>
    </div>
</template>

<style scoped>
.page {
    display: flex;
    flex-direction: column;
    gap: 1rem;
    max-width: 720px;
    margin: 0 auto;
}

.page-heading h1 {
    margin: 0 0 0.25rem;
    font-size: clamp(1.5rem, 3vw, 1.9rem);
    line-height: 1.25;
}

.page-heading p {
    margin: 0;
    color: var(--caomei-color-text-muted);
    font-size: var(--caomei-font-size-md);
}

.meta {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    margin: 0;
}

.meta > div {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
}

.meta dt {
    min-width: 4.5rem;
    color: var(--caomei-color-text-muted);
    font-size: var(--caomei-font-size-sm);
}

.meta dd {
    margin: 0;
    overflow-wrap: anywhere;
}

.form {
    display: flex;
    flex-direction: column;
    gap: 1rem;
    align-items: flex-start;
}
</style>
