<script setup lang="ts">
interface HealthResponse {
    code: number
    message: string
    data: {
        status: string
        version: string
        timestamp: string
        uptime: number
    }
    timestamp: string
}

interface DbHealthResponse {
    code: number
    message: string
    data: {
        connected: boolean
        databaseType: string
        timestamp: string
    }
    timestamp: string
}

const { data: healthData, pending, refresh } = await useFetch<HealthResponse>('/api/health')
const { data: dbHealth, pending: dbPending, refresh: dbRefresh } = await useFetch<DbHealthResponse>('/api/health/database')

const isLoading = computed(() => pending.value || dbPending.value)
</script>

<template>
    <div class="home-page">
        <Card>
            <template #title>
                <div class="card-title">
                    <i class="pi pi-home" />
                    <span>RSS Impact Next</span>
                </div>
            </template>
            <template #content>
                <p class="welcome-text">
                    欢迎使用 RSS Impact Next - 基于 Nuxt 4 的全栈 RSS + Hook 系统
                </p>

                <div class="status-section">
                    <h3>系统状态</h3>
                    <div class="status-grid">
                        <div class="status-item">
                            <span class="label">服务状态:</span>
                            <Tag
                                v-if="healthData?.data?.status === 'ok'"
                                value="运行中"
                                severity="success"
                            />
                            <Tag
                                v-else
                                value="异常"
                                severity="danger"
                            />
                        </div>

                        <div class="status-item">
                            <span class="label">数据库状态:</span>
                            <Tag
                                v-if="dbHealth?.data?.connected"
                                :value="dbHealth?.data?.databaseType || 'SQLite'"
                                severity="success"
                            />
                            <Tag
                                v-else
                                value="未连接"
                                severity="danger"
                            />
                        </div>

                        <div class="status-item">
                            <span class="label">运行时间:</span>
                            <span>{{ Math.floor(healthData?.data?.uptime || 0) }} 秒</span>
                        </div>
                    </div>
                </div>

                <div class="actions">
                    <Button
                        label="刷新状态"
                        icon="pi pi-refresh"
                        :loading="isLoading"
                        @click="refresh(); dbRefresh()"
                    />
                </div>
            </template>
        </Card>

        <Card class="mt-4">
            <template #title>
                <div class="card-title">
                    <i class="pi pi-list" />
                    <span>API 端点</span>
                </div>
            </template>
            <template #content>
                <div class="api-list">
                    <div class="api-item">
                        <code>GET /api/health</code>
                        <span>健康检查</span>
                    </div>
                    <div class="api-item">
                        <code>GET /api/health/database</code>
                        <span>数据库状态</span>
                    </div>
                    <div class="api-item">
                        <code>POST /api/auth/register</code>
                        <span>用户注册</span>
                    </div>
                    <div class="api-item">
                        <code>POST /api/auth/login</code>
                        <span>用户登录</span>
                    </div>
                    <div class="api-item">
                        <code>GET /api/auth/session</code>
                        <span>获取会话</span>
                    </div>
                    <div class="api-item">
                        <code>POST /api/auth/logout</code>
                        <span>用户登出</span>
                    </div>
                </div>
            </template>
        </Card>
    </div>
</template>

<style scoped>
.home-page {
    max-width: 800px;
    margin: 0 auto;
}

.card-title {
    display: flex;
    align-items: center;
    gap: 0.5rem;
}

.welcome-text {
    color: var(--text-color-secondary);
    margin-bottom: 1.5rem;
}

.status-section h3 {
    margin-bottom: 1rem;
    font-size: 1rem;
    color: var(--text-color-secondary);
}

.status-grid {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
}

.status-item {
    display: flex;
    align-items: center;
    gap: 0.5rem;
}

.status-item .label {
    min-width: 100px;
    color: var(--text-color-secondary);
}

.actions {
    display: flex;
    gap: 0.75rem;
    margin-top: 1.5rem;
}

.api-list {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
}

.api-item {
    display: flex;
    align-items: center;
    gap: 1rem;
    padding: 0.5rem;
    background-color: var(--surface-color);
    border-radius: 4px;
}

.api-item code {
    background-color: var(--border-color);
    padding: 0.25rem 0.5rem;
    border-radius: 4px;
    font-family: monospace;
    font-size: 0.875rem;
}

.api-item span {
    color: var(--text-color-secondary);
}

.mt-4 {
    margin-top: 1rem;
}
</style>
