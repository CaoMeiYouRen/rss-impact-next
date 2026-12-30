# 页面抓取与全文抓取分层架构（候选草案）

> 状态：**阶段 A 已完成并归档（2026-12-30，决策卡 `dec_4bb70b61` 组合 1：页面抓取阶段 A + 仓库卫生 D）；阶段 B/C 仍未启动候选**（归档记录见 `../todo-archive.md`）
> 关联：[积压待办](../backlog.md)、[路线图](../roadmap.md)、[当前待办](../todo.md)
> 范围：阶段 A 已于 2026-12-30 完成并归档（以 `docs/plan/todo-archive.md` 为准）；阶段 B/C 未启动，仍为架构候选（不引入浏览器 sidecar/Redis 除非后续裁定）。

## 1. 背景与问题现状

当前全文抓取能力位于 `lib/rss/fulltext.ts` 与 `server/services/feed-fetch.service.ts`：

- **同步阻塞入库**：`fetchFeed` 在文章入库前同步执行全文抓取，抓取慢或失败会拖慢整轮 RSS 拉取与入库。
- **批量上限与并发**：单次仅抓取前 `MAX_FULLTEXT_ARTICLES = 50` 篇，`FeedFetchService` 实例级 `PQueue` 并发 `FULL_TEXT_CONCURRENCY = 5`（跨实例不共享）；超出部分直接保留 RSS 原文。
- **静态提取**：`extractFullText` 使用 `jsdom` 在 `article` / `main` / `[role="main"]` / `body` 中提取正文并剔除噪音节点，无法处理依赖 JavaScript 渲染的页面。
- **缺少质量判定**：仅以“抓取正文长度不短于原文”决定是否覆盖，无法识别空壳页、登录墙、验证码页、错误页或低质量摘要页。
- **缺少按域名限流与退避**：同一实例内所有站点共享同一队列，未按域名隔离，也未统一处理 `429` / `Retry-After` 退避。
- **Hook 时机耦合**：正常 Hook 在文章入库后立即派发；若未来全文异步化，依赖全文的 Hook 需要明确等待/超时回退语义。
- **出站能力复用**：`lib/rss/fetcher.ts` 已具备代理、SSRF/DNS 固定、逐跳重定向校验、总超时与响应体上限，是唯一出站请求入口的现成基础。

## 2. 目标与非目标

### 目标

1. RSS 拉取快速入库，全文抓取异步执行，不阻塞订阅源刷新。
2. 统一出站安全边界：所有页面抓取仍经 `lib/rss/fetcher.ts`，禁止绕过代理/SSRF/DNS 固定/重定向每跳校验/超时/体积限制。
3. 分层提取：默认静态提取（Readability），按需可选浏览器渲染（独立 sidecar 或外部服务），仅在质量判定失败时回退浏览器。
4. 全文队列可观测、可重试、按域名限流、去重，并正确处理 `429`/`Retry-After`。
5. 质量评分可解释，低质量结果不覆盖 RSS 原文，记录抓取状态与来源。
6. 遵守目标站点 robots 与 ToS，不绕过登录墙、付费墙、验证码或访问控制。

### 非目标

- 不绕过任何登录墙、付费墙、验证码或反爬访问控制。
- 不将浏览器渲染作为默认路径，不在应用进程内直接启动 Chromium。
- 不在本候选阶段实现代码、迁移或依赖变更；是否进入后续阶段由用户另行裁定。

## 3. 推荐分层架构

### 3.1 唯一出站入口：`lib/rss/fetcher.ts`

- 作为 RSS 与页面抓取（含 sidecar 回调/外部服务请求）的唯一出站请求入口。
- 复用现有能力：代理配置（HTTP/HTTPS/SOCKS）、SSRF 与私网/元数据拦截、DNS 解析固定连接 IP、重定向每一跳重新校验、总超时、响应体字节上限、User-Agent/Accept 控制。
- 页面抓取补充：HTML `Content-Type` 校验、字符集处理、`Retry-After` 解析、按域名限流钩子与请求去重键。
- 任何浏览器 sidecar 或外部渲染服务也必须通过受控入口调用，禁止 sidecar 自行访问公网或绕过 SSRF 守卫；应用访问内网 sidecar 时通过显式允许列表/受控通道放行（仅限 sidecar 地址），sidecar 访问目标页时由应用下发已校验 URL 并复用代理或受控出站策略（实施阶段细化）。

### 3.2 纯函数提取器：`extract(html, url)`

- 接口为纯函数：`extract(html: string, url: string): ExtractionResult`，不联网、不读全局状态、不写数据库。
- 默认实现：Readability 风格正文提取（可评估 `@mozilla/readability` + `jsdom` 或项目内等价实现），输出标题、正文 HTML、作者、发布时间、摘要、站点名等元数据。
- 可选 adapter：Postlight Parser（如 `@postlight/parser`）仅作为可选 adapter，且**只接收已抓取的 HTML**，禁止其内部联网逻辑；是否保留该 adapter 待用户裁定。
- 输出必须经现有 `sanitizeHtml` / DOMPurify 过滤 XSS，保持现有文章字段语义。

### 3.3 可选独立 Playwright sidecar

- 默认关闭；通过 Compose profile 或外部服务适配接入，应用进程不直接依赖 Playwright。
- 仅允许内网调用（应用 → sidecar），sidecar 不暴露公网；调用需鉴权/共享密钥与超时/体积限制。
- 访问目标 URL 前由应用侧完成 SSRF/DNS 固定与策略校验；sidecar 侧再次拒绝私网、metadata、`file:`/`data:` 等 scheme。
- 资源与并发隔离：独立容器/进程、独立 CPU/内存/PID 限制、并发上限与队列，崩溃或超时不拖垮主应用。
- 不持久化浏览器会话 Cookie/登录态，不绕过登录墙/付费墙/验证码。

### 3.4 抓取策略：`static` / `browser` / `auto`

- `static`：仅静态抓取 + 纯函数提取（默认）。
- `browser`：显式使用浏览器渲染（需配置 sidecar 或外部服务）。
- `auto`：先静态抓取并提取，仅当正文质量判定失败（空壳页、正文过短、链接密度过高、明显错误/验证码页等）时回退浏览器；浏览器仍失败则保留 RSS 原文。
- 浏览器回退需记录原因与结果，避免对同一 URL 反复触发。

### 3.5 全文异步队列

- RSS 拉取与文章入库保持快速路径；需要全文的文章在入库后入队异步处理。
- 共享队列 + 按域名限流（每域名并发/间隔可配置），避免对单站点造成压力。
- 去重：同一 `link`（规范化后）在队列中合并/去重；已完成且质量达标的结果可复用。
- 退避：`429`/`503` 与 `Retry-After` 按站点退避；失败重试有上限并记录错误。
- 持久化与恢复：队列任务状态可持久化或可从文章状态重建，进程重启后可继续未完成任务（实现阶段再定细节）。

### 3.6 文章状态与质量评分

- 文章记录候选字段（最终命名/是否新增字段待裁定）：
  - `fullTextStatus`：如 `pending` / `fetched` / `fallback` / `failed` / `skipped`。
  - `fullTextSource`：如 `rss` / `static` / `browser`。
  - `fullTextScore`：质量评分（0–1 或 0–100，待定）。
- 质量评分维度：正文长度、段落/文本密度、链接密度、噪声比例、标题/作者/时间元数据完整度、空壳页/错误页/验证码特征等。
- 评分低于阈值时不覆盖 RSS 原文，保留原内容并记录状态，便于管理端诊断与人工重试。

### 3.7 Hook 等待语义

- 依赖全文的 Hook 在全文完成后触发；或设置等待超时，超时后回退使用 RSS 原文并标记来源。
- 不依赖全文的 Hook 仍可在入库后立即触发（保持现有行为）。
- 需明确哪些 Hook 类型/配置视为“依赖全文”，以及超时时间与失败语义（待用户裁定）。

### 3.8 合规边界

- 遵守目标站点 `robots.txt` 与 ToS；对禁止抓取的路径跳过并记录。
- 不绕过登录墙、付费墙、验证码或访问控制；检测到此类页面时视为质量失败并保留 RSS 原文。
- 提供 User-Agent 标识与合理的抓取频率；支持按站点禁用浏览器渲染或全文抓取。

## 4. 候选影响文件与测试

### 候选影响文件（仅登记，未实施）

- `lib/rss/fulltext.ts`：拆分纯函数 `extract(html, url)` 与质量评分，保留现有 `getFullText` 兼容包装。
- `lib/rss/fetcher.ts`：作为唯一出站入口，补充 HTML 抓取选项、`Retry-After`、域名限流/去重钩子。
- 新增候选模块：全文队列/调度（如 `server/services/fulltext-queue.service.ts`）、质量评分与策略选择（`lib/rss/extract-quality.ts`）。
- `server/services/feed-fetch.service.ts`：移除入库前同步全文阻塞，改为入库后入队；接入 Hook 等待/回退语义。
- 实体与迁移候选：`server/entities/article.entity.ts` 增加 `fullTextStatus`/`fullTextSource`/`fullTextScore` 字段及对应迁移。
- 浏览器 sidecar 候选：`docker-compose.yml`（profile/独立服务、资源限制、仅内网）、`Dockerfile`/独立 sidecar 镜像、`docs/usage.md` 部署与反向代理说明。
- 管理端诊断候选：后台任务/文章全文状态查看与手动重试（`/api/admin/*` 或管理端页面，待裁定）。
- 配置候选：抓取策略、质量阈值、每域名限流、Hook 等待超时、sidecar/外部服务地址与密钥（`.env.example`/`docs/usage.md`）。

### 候选测试

- 单元测试：`extract(html, url)` 纯函数（正文/元数据/XSS/编码/空壳页）、质量评分边界、策略 `static`/`browser`/`auto` 选择、`Retry-After` 解析、域名限流与去重。
- 出站安全测试：复用 `lib/rss/fetcher.test.ts` 与 `url-guard-dns.test.ts`，覆盖 SSRF/私网/metadata/重定向每跳校验/超时/体积限制；新增页面抓取用例。
- 队列与集成测试：RSS 快速入库不阻塞、异步全文完成更新文章、失败回退原文、429/退避、Hook 等待与超时回退。
- mock 渲染器：sidecar/外部服务 mock，验证仅内网调用、鉴权、拒绝私网/metadata/`file:` scheme、超时与并发限制。
- 迁移测试：新增字段在 SQLite/PostgreSQL/MySQL 的迁移与回滚。
- E2E/管理端（若纳入）：全文状态展示与重试入口（需真实浏览器验证）。

## 5. 实施阶段（建议，未排期）

1. **阶段 A：默认静态增强（无浏览器）**：纯函数 `extract`（Readability 默认）、质量评分、异步队列 + 按域名限流/去重/退避、文章状态字段、Hook 等待/回退、出站入口复用、单测与集成测试。
2. **阶段 B：可选浏览器 sidecar**：独立 Playwright sidecar（默认关闭、Compose profile/外部服务适配、仅内网、SSRF 二次校验、资源/并发隔离）、`auto` 质量失败回退、mock 渲染器测试与部署文档。
3. **阶段 C：扩展适配与外部服务**：Postlight adapter 评估/接入（仅吃已抓 HTML）、外部渲染服务适配、管理端诊断与手动重试、按站点策略配置。

阶段 A 已于 2026-12-26 随阶段 4（组合 1）立项，并于 2026-12-30 完成归档；阶段 B/C 是否启动、顺序与范围需用户另行确认。

## 6. 待用户裁定项

> 阶段 A 已按默认实现完成并归档（2026-12-30，详见 `../todo-archive.md`）；以下裁定项中阶段 A 相关项（Readability/字段/Hook 等待/robots 默认遵守）已按默认落地，剩余主要针对阶段 B/C 与后续演进。

1. 默认 extractor 是否采用 Readability（`@mozilla/readability` + `jsdom` 或项目内实现）。
2. 是否保留 Postlight Parser 作为可选 adapter（仅处理已抓取 HTML）。
3. 浏览器渲染采用独立 Playwright sidecar 还是外部服务（或两者均支持、默认关闭）。
4. 文章新增字段命名/类型（`fullTextStatus`/`fullTextSource`/`fullTextScore`）与迁移策略。
5. 依赖全文的 Hook 判定方式、等待超时与超时回退语义。
6. robots/ToS 合规策略：是否默认遵守 robots、违规站点跳过策略与用户可配置边界。
7. 何时进入后续阶段（阶段 A/B/C 的启动条件与优先级）。
