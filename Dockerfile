# Node 24 + Alpine 3.23（docker-builder 基线）：caomei-ui 要求 >=22，当前 better-sqlite3 12.6.2 未验证 Node 26
# 升级基座 tag 前须确认 better-sqlite3/bcrypt 支持目标 Node 与 Alpine，并复跑 pnpm run test 与构建
FROM caomeiyouren/alpine-nodejs:alpine3.23-node24.18 AS nodejs

# RUN npm config set registry https://registry.npmmirror.com && \
#     pnpm config set registry https://registry.npmmirror.com

FROM caomeiyouren/alpine-nodejs-minimize:alpine3.23-node24.18 AS runtime

# 阶段一：构建阶段
FROM nodejs AS builder

WORKDIR /app

COPY package.json .npmrc pnpm-lock.yaml /app/

RUN pnpm i --frozen-lockfile

COPY . /app

RUN pnpm run build

# 阶段二：缩小阶段
FROM nodejs AS docker-minifier

WORKDIR /app

RUN pnpm add @vercel/nft@0.24.4 fs-extra@11.2.0 --save-prod

COPY --from=builder /app /app

RUN export PROJECT_ROOT=/app/ && \
    node /app/scripts/minify-docker.mjs && \
    rm -rf /app/node_modules /app/scripts && \
    mv /app/app-minimal/node_modules /app/ && \
    rm -rf /app/app-minimal

# 阶段三：生产阶段
FROM runtime

ENV NODE_ENV production

WORKDIR /app

COPY --from=docker-minifier /app /app

EXPOSE 3000

CMD ["node", "<%= mainFile %>"]
