# Node 24.22.2+（满足 engines 与 push-all-in-one 安全版本要求）
# 升级基座 tag 前须确认 better-sqlite3/bcrypt 支持目标 Node 与 Alpine，并复跑 pnpm run test 与构建
FROM node:24.22.2-alpine3.23 AS builder

ENV NUXT_TELEMETRY_DISABLED=1

WORKDIR /app

RUN corepack enable && corepack prepare pnpm@11.28.5 --activate

# 显式白名单复制构建输入，避免 COPY . 将 .env/.data/tests 等带入镜像
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc nuxt.config.ts tsconfig.json app.vue ./
COPY assets ./assets
COPY components ./components
COPY composables ./composables
COPY i18n ./i18n
COPY layouts ./layouts
COPY lib ./lib
COPY middleware ./middleware
COPY pages ./pages
COPY plugins ./plugins
COPY public ./public
COPY server ./server
COPY utils ./utils

# better-sqlite3/bcrypt 在 Alpine 无预编译时回退源码构建
RUN apk add --no-cache python3 make g++
# 可选 npm registry 镜像（默认使用官方 registry；网络受限环境可 --build-arg NPM_REGISTRY=...）
ARG NPM_REGISTRY=
RUN if [ -n "$NPM_REGISTRY" ]; then pnpm config set registry "$NPM_REGISTRY"; fi
RUN pnpm install --frozen-lockfile
RUN pnpm run build

FROM node:24.22.2-alpine3.23 AS runtime

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    NUXT_TELEMETRY_DISABLED=1

WORKDIR /app

RUN mkdir -p /app/.data /app/data/download && chown -R node:node /app

COPY --from=builder --chown=node:node /app/.output /app/.output

USER node

STOPSIGNAL SIGTERM

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/api/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", ".output/server/index.mjs"]
