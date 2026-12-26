# 下一阶段规划评估（2026-12-26）

> 状态：**2026-12-26 用户决策卡 `dec_4bb70b61` 选择组合 1（页面抓取阶段 A + 仓库卫生 D）；已按 `docs/plan/todo.md` 阶段 4 立项推进，仅组合 1，不纳入组合 2/3/AI/账号/多实例。** 本文件保留为决策前的评估与裁定依据（评估时基线：无进行中阶段；原始评估约束为仅文档评估，后续阶段 4 登记与实施另行记录于 `todo.md`）。
> 基线：`master` = `origin/master` = `c73788f`（2026-12-26 核对）；CI 最近一次 `c73788f` 的 Test / Release / Run TODO to Issue 均 success；阶段 3 已收口（评估时无进行中阶段；2026-12-26 决策后阶段 4 已立项）。
> 关联：[当前待办](../todo.md)、[积压待办](../backlog.md)、[路线图](../roadmap.md)、[迁移方案](../migration.md)、[页面抓取与全文抓取分层架构候选](./2026-12-25-page-fetching-fulltext-architecture.md)。

## 1. 现状核对（2026-12-26）

### 1.1 阶段与仓库状态

| 项目 | 现状 |
| :--- | :--- |
| 当前阶段 | 无进行中阶段；新定位阶段 1（S1.0–S1.4）、阶段 2（2A–2F）、阶段 3（3S-A/3S-B/3A/3B/3C/3D）均已完成并独立 Review Gate Pass；阶段 4 未开始 |
| 当前待办 | `docs/plan/todo.md` 仅保留阶段 2/3 历史完成记录；无新阶段条目 |
| 工作区 / 远端 | 干净（评估前基线）；HEAD 与 `origin/master` 一致（`c73788f`） |
| 最近 CI | `c73788f`：Test / Release / Run TODO to Issue success（docs-only 未触发 Publish Docker Image）；`d0f9f2f`：Test / Publish Docker Image（仅 test 作业）/ Release / Run TODO success |
| 未关闭工作流失败 | `Dependabot Updates` 连续失败（既有，非本轮引入）；`Run TODO to Issue` 在 `d0f9f2f` 自动创建了噪音 Issue #31（标题 `to Issue；注意 Dependabot 告警处理）。`） |
| 包版本 / tag | 仓库当前无 release tag；`package.json` 无独立版本号；Release 工作流 semantic-release 命令保持注释，未自动发布 |

### 1.2 依赖、告警、PR 与 Issue（只读核对）

| 类别 | 现状 | 性质 |
| :--- | :--- | :--- |
| Open Dependabot 告警 | 3 条：1 high（`domutils` GHSA-42h4-gpjh-8xhf）、2 medium（`domutils` GHSA-pvqx-4ghw-x6gp、GHSA-qx47-vpjg-465w）；依赖链为 `stylelint-config-cmyr@1.0.0 → postcss-html → htmlparser2 → domutils@3.2.2`，属 devDependencies | 需处理或可审计豁免；先评估升级 `stylelint-config-cmyr`/`postcss-html` 或 overrides |
| Open PR | 6 个，均为 Dependabot：PR #3 `pnpm/action-setup 4.3.0 → 6.1.1` 可合并但 Test 失败（UNSTABLE）；PR #8/#13/#16/#21/#30 与 `package.json`/`pnpm-lock.yaml` 冲突（DIRTY） | 可自动化的依赖同步候选；合并/关闭 PR 需按仓库规则明确授权 |
| Open Issue | #31（bot 自动生成、无业务含义）：由 `docs/usage.md` 发布 checklist 中出现字面量 “Run TODO to Issue” 被 `Run TODO to Issue` 工作流匹配产生 | 需清理（关闭 Issue、避免文档触发词或调整工作流匹配）；不代表功能缺陷 |
| 远程同步 | `git fetch --all --prune` 无新增提交；工作区干净 | 无冲突 |

### 1.3 待人工 / 待裁定项归并

| 编号 | 事项 | 当前状态 | 是否可自动执行 | 需外部输入 / 授权 |
| :---: | :--- | :--- | :---: | :--- |
| H1 | 真实生产旧库迁移执行 | 3C CLI 已完成；真实数据未读取未迁移 | 否 | 需用户提供脱敏备份副本/迁移窗口并人工执行 |
| H2 | 真实 Auth0/OIDC 凭据联调 | 3B mock provider 集成测试通过；未连真实 IdP | 否 | 需用户提供凭据与回调地址（不得在仓库/日志打印） |
| H3 | `demo` 模式、邮箱验证、密码重置、旧 `accessToken`/API Token 取舍 | 阶段 3 按推荐默认暂缓（3B/3C 已登记） | 否（账号/邮件类需 SMTP 与产品决定） | 需用户裁定 |
| H4 | 正式发布授权（semantic-release、镜像推送、tag、Release） | 3D 已交付 checklist；Release 命令保持注释；镜像仅手动 `publish=true` | 否 | 需用户明确授权，且按新规则先完成 git log 审计 |
| H5 | `AGENTS.md` 当前阶段同步授权 | 未修改，仍为待授权项 | 否 | 需用户明确授权 |
| H6 | 页面抓取/全文抓取分层 7 项决策（草案 §6） | 2026-12-26 已选组合 1，阶段 A 已立项实施；B/C 仍未启动 | 阶段 A 自动实施中；sidecar/外部服务阶段需额外确认 | 需用户裁定（见 §5 #1–#4 合并后的页面抓取决策） |
| H7 | 6 个 Open PR / 3 条 Dependabot 告警 / Issue #31 清理 | 本轮只读核对 | 可自动化准备与验证；合并 PR、关闭 Issue 需用户授权边界 | 需用户确认是否授权合并/关闭与清理策略 |
| H8 | 单实例限流 / `TRUSTED_PROXIES` / 多实例共享缓存 | 3S-A/3D 已文档化单实例边界与反向代理配置；未引入 Redis | 单实例文档已闭环；多实例能力需立项 | 需用户确认是否进入多实例支持（Redis/唯一约束/持久队列） |
| H9 | `/api/feeds/import` 16MiB 缓冲 | **已在 3S-A 完成**：`requireAuth` 在读取 body 前执行，`body-limit-guard` 预检会话，`body-limit` 流式限流与中断测试通过 | 已闭环，无需重复实现 | 仅保留回归验证；如有新发现另登记 |

## 2. 下一阶段候选矩阵

> 以下候选均为“未立项”评估；`可自动执行` 指在用户确认范围后可交由自动化实现与验证的部分，不代表已授权。

| 候选 | 目标与范围 | 可自动化 vs 需外部输入 | 依赖 | 粗估 | 风险 / 放弃条件 |
| :--- | :--- | :--- | :--- | :---: | :--- |
| **A. 页面抓取/全文抓取分层（阶段 A 静态增强）** | 纯函数 `extract(html,url)`（Readability 默认）、质量评分、异步全文队列、按域名限流/去重、`429`/`Retry-After` 退避、Article 状态字段与迁移、依赖全文 Hook 等待/超时回退、出站复用 `fetcher.ts`；无浏览器 | 大部分可自动实现与测试；字段命名/Hook 语义/合规策略需裁定 | 阶段 1/2 既有 `lib/rss`、`fetcher`、Hook 引擎、迁移基础设施 | 6–10 人日 | 质量阈值误判/迁移兼容/Hook 时序回归；若无法在不破坏 RSS 快速入库与 Hook 语义的前提下实现，回退为“仅保留同步全文抓取 + 文档说明” |
| **B. 页面抓取/全文抓取分层（阶段 B 可选浏览器）** | 独立 Playwright sidecar（默认关闭、仅内网、Compose profile/外部服务适配、SSRF 二次校验、资源与并发隔离）、`auto` 质量失败回退、mock 渲染器测试 | 可自动实现与 mock 验证；真实浏览器镜像/资源配额与部署拓扑需确认 | 候选 A；Compose/Docker 3D 加固基线 | 5–8 人日 | 容器资源/安全面扩大、目标站点 ToS/robots 风险；若用户不部署浏览器或合规不可接受则放弃，仅保留 `static` |
| **C. 页面抓取扩展适配与外部服务（阶段 C）** | Postlight 可选 adapter（仅吃已抓 HTML）、外部渲染服务适配、管理端全文诊断/重试、按站点策略 | 可自动实现；外部服务契约/凭据需外部输入 | 候选 A/B；管理端 3A 基础设施 | 2–4 人日 | 额外适配维护成本/依赖供应链；无明确需求则不实施 |
| **D. 发布与仓库卫生收敛** | 清理 3 条 Dependabot 告警（评估升级/override 或可审计豁免）、同步 6 个 Dependabot PR（含 PR #3 Test 失败）、修复/禁用 Issue #31 噪音来源、排查 `Dependabot Updates` 失败；发布 checklist 预演（只读/本地验证） | 依赖升级/测试/文档可自动；合并 PR、关闭 Issue、豁免与发布需用户授权 | 3D 发布 checklist；当前 CI 基线 | 1–3 人日 | 依赖大版本冲突/工具链回归；若升级破坏 ESLint/stylelint/lint 生态则保留告警并登记可审计豁免；发布授权未给时只做本地准备 |
| **E. 阶段 4 AI 友好增强（4A/4B）** | 4A 阅读页 AI 摘要/翻译入口；4B 自然语言规则草稿（预览、手动保存、不自动执行）；复用阶段 2 AI 封装与用户自配模型 | 可自动实现与测试；是否启动/选 4A 或 4B 需用户决定 | 阶段 2 AI 配置/调用封装；无外部模型时需 mock/降级测试 | 5–10 人日 | 提示注入/输出不可控/外部模型不可用/需求不明确；若用户不需要可关闭候选，保留旧 AI Hook |
| **F. 账号与通信能力补齐** | `demo` 模式、邮箱验证、密码重置、旧 accessToken/API Token 策略 | 否（SMTP/产品决策需外部输入）；实现可自动但需先定方案 | 3B 认证基座；SMTP 通道（真实凭据由用户提供，不入库） | 3–6 人日 | 无 SMTP/无明确需求时做伪功能；建议仅在部署确有需要时单列 |
| **G. 多实例与扩展性** | Redis 共享缓存/限流、DailyCount 跨实例唯一约束/原子 upsert、队列持久化 | 可自动实现与容器验证；是否引入 Redis 需部署决策 | 部署形态确认；可能新增外部依赖/Compose 服务 | 4–8 人日 | 增加部署门槛与依赖；单实例部署不需要则放弃或延后 |

## 3. 候选切片与可证伪验收

### 3.1 候选 A（页面抓取阶段 A，建议优先）

| 切片 | 内容 | 可证伪验收 |
| :--- | :--- | :--- |
| A1 纯函数 extractor | `extract(html,url)`（Readability 默认，可选 adapter 仅吃 HTML）；输出标题/正文/作者/时间/摘要；XSS 过滤 | 单测夹具覆盖正文/元数据/编码/空壳页/噪声节点；断言 extract 不调用 `fetchUrl`/网络模块；XSS 载荷被 `sanitizeHtml` 清洗 |
| A2 质量评分与策略 | 长度/段落/链接密度/空壳页/验证码特征评分；`static`/`auto` 策略判定；低分不覆盖 RSS 原文 | 表驱动单测覆盖阈值边界与典型空壳/错误页；测试断言低分时文章内容保持 RSS 原文且记录状态 |
| A3 异步队列与限流 | RSS 入库不等待全文；共享队列、按域名并发/间隔、URL 去重、`429`/`Retry-After` 退避、失败上限 | 集成测试：慢全文不阻塞 `fetchFeed` 返回；同域名并发不超限；重复 link 只入队一次；`429` 后按 `Retry-After` 退避 |
| A4 数据字段与迁移 | Article 增加 `fullTextStatus`/`fullTextSource`/`fullTextScore`（命名待裁定）与 SQLite/PG/MySQL 迁移/回滚 | 迁移测试三引擎 SQL 分支/幂等/回滚；旧数据默认状态兼容；文章 API/序列化不泄露内部细节 |
| A5 Hook 等待/回退 | 依赖全文 Hook 等待完成；超时回退 RSS 原文并标注来源；不依赖全文 Hook 保持即时 | 测试：Hook 在全文完成后触发；超时路径使用 RSS 原文且不重复触发；原有 Hook 回归不破坏 |
| A6 文档与配置 | `.env.example`/`docs/usage.md` 配置说明与限制（单实例/单进程队列、robots 合规）；管理端诊断若纳入 | `lint:md`/`docs:build` 通过；文档与实际默认值/常量一致（可静态断言） |

### 3.2 候选 D（发布与仓库卫生收敛）

| 切片 | 内容 | 可证伪验收 |
| :--- | :--- | :--- |
| D1 告警与依赖 | 评估 `domutils` 告警修复路径（上游升级/override/可审计豁免）；验证不影响 stylelint/lint | `gh api .../dependabot/alerts` 告警清零或有可审计豁免记录；`lint` 0 error |
| D2 PR 同步 | 逐个 rebase/验证 6 个 Dependabot PR（优先 PR #3 `pnpm/action-setup`），解决冲突或登记关闭理由 | 每个 PR 的 Test/lint/build 结果记录；不合并未验证 PR；`pnpm install --frozen-lockfile` 通过 |
| D3 机器人噪音 | 关闭 Issue #31；调整 `docs/usage.md` 检查清单措辞或 `todo.yml` 匹配范围，避免再次由文档触发假 Issue | 后续 push 不新增同类 Issue；`Run TODO to Issue` 工作流 success |
| D4 Dependabot Updates 失败 | 查失败日志定位原因（分组/配置/权限/锁文件），修复或登记外部阻塞 | 工作流恢复 success 或有根因与豁免记录 |
| D5 发布 checklist 预演 | 按 `docs/usage.md` §3.5 逐项只读/本地演练；生成发布前审计摘要（git log 审计、版本影响、风险） | 不触发 release/tag/镜像 push；checklist 每项有证据或待人工标记 |

### 3.3 候选 E/F/G

- **B/C（浏览器 sidecar / 扩展适配）**：启动前另行细化切片与可证伪验收入表；测试与 mock 渲染器依据见 2026-12-25 草案 §4，当前不进入推荐启动批次。
- **E（AI 友好）**：4A 验收为阅读页按需摘要/翻译、loading/错误/重试/关闭、无硬编码密钥、i18n/暗色/移动/a11y 与真实浏览器证据；4B 验收为草稿预览/手动保存、结构/正则校验、提示注入/SSRF/日志脱敏测试、无 AI 可手动编辑。依赖阶段 2 AI 配置。
- **F（账号/通信）**：邮箱验证/密码重置需可配置 SMTP（无 SMTP 时功能关闭且文档说明）；demo/accessToken 需先出认证/权限影响面与回滚方案；每项独立测试与安全评估。
- **G（多实例）**：Redis 共享限流/缓存需 Compose 可选服务与单实例默认不回归；DailyCount 唯一约束/upsert 需三引擎迁移与并发测试；不以“以后可能用得上”长期保留，部署需求明确才做。

## 4. 候选组合推荐

| 组合 | 包含 | 适合场景 | 说明 |
| :--- | :--- | :--- | :--- |
| **组合 1（推荐）：页面抓取阶段 A + 仓库卫生 D** | A1–A6 + D1–D4（D5 仅本地预演） | 当前无阶段、希望推进高价值差异化能力，同时清理 3D 收口后的依赖/PR/机器人噪音 | 两项均可大部分自动实现与验证；不引入浏览器 sidecar/Redis/新外部依赖；发布仍不触发，D5 仅准备 |
| 组合 2：先发布准备 D + 首次发布 | D1–D5 后按 checklist 请求发布授权 | 用户希望先产出首个可发布版本 | 依赖 H4 明确发布授权与 git log 审计；本评估不触发任何发布动作 |
| 组合 3：阶段 4 AI 友好（4A 或 4B 二选一） | E + 必要的 D1/D2 | 用户希望先做 AI 辅助入口 | 依赖用户明确选择 4A 或 4B；不做对话/工作流/Agent 套件 |
| 组合 4：账号/多实例专项 | F 或 G | 部署需要 SMTP 账号能力或多实例水平扩展 | 均需先定产品/部署方案，不建议无需求预做 |

**推荐**：若用户优先推进功能演进，选择 **组合 1**（页面抓取阶段 A 优先，D1–D4 作为并行清理）；若用户优先发布，选择 **组合 2**。两者均在获得用户确认后另开实施任务并在 `todo.md` 登记，当前不改变阶段状态。

## 5. 待用户裁定项（≤6）

> 将页面抓取草案 §6 的 7 项与待人工项合并为 6 组；推荐默认仅作建议，不代表已裁定。

| # | 议题 | 选项 | 推荐默认 |
| :---: | :--- | :--- | :--- |
| 1 | **下一阶段主线与启动** | A 页面抓取阶段 A（+ D 仓库卫生并行）；B 先做发布准备/首次发布；C 阶段 4 AI 友好；D 账号/多实例专项；E 暂不启动 | **A（组合 1）**：页面抓取阶段 A + D1–D4；不引入浏览器 sidecar/Redis |
| 2 | **页面抓取 extractor 与适配** | A 默认 Readability + 不默认 Postlight + sidecar 默认关闭；B 同时保留 Postlight adapter；C 首阶段直接做浏览器 sidecar | **A**：纯函数 `extract` 默认 Readability，Postlight 仅作可选 adapter（仅吃已抓 HTML），浏览器默认关闭，阶段 B 再按需评估 |
| 3 | **页面抓取数据与 Hook 语义** | A 新增 `fullTextStatus`/`fullTextSource`/`fullTextScore` + 依赖全文 Hook 等待/超时回退 RSS 原文；B 不新增独立字段（复用 content 长度）；C Hook 不等待全文 | **A**（字段名/类型可在实施前微调；超时回退 RSS 原文，不重复触发 Hook） |
| 4 | **合规与范围** | A 默认遵守 robots/ToS、检测登录墙/付费墙/验证码时回退 RSS 原文并跳过；B 不检查 robots 仅按站点配置禁用；C 允许用户绕过（不推荐） | **A**（不绕过登录墙/付费墙/验证码/访问控制；robots 拒绝时跳过并记录） |
| 5 | **依赖告警/PR/Issue 与发布授权** | A 授权在验证通过后清理/合并 3 条告警与 6 个 Dependabot PR（含 PR #3 同步）+ 关闭 Issue #31 + 修复机器人噪音，但**不发布**；B 仅清理告警/PR，不动 Issue/工作流；C 暂不处理；发布授权另行确认 | **A + 发布另行确认**：合并 PR/关闭 Issue 前展示验证结果；发布/tag/镜像推送不自动执行，需单独授权与 git log 审计 |
| 6 | **账号/多实例/AGENTS 同步** | A 暂缓 `demo`/邮箱验证/密码重置/旧 accessToken/Redis 多实例，仅保留 backlog；B 现在选做其中一项；C 同时授权同步 `AGENTS.md` 当前阶段（仅事实状态） | **A + AGENTS 同步另行授权**：无 SMTP/多实例部署需求前不预做；`AGENTS.md` 未获单独授权前不改 |

## 6. 验证与门槛

- 原始评估仅文档改动：`pnpm run lint:md`、`pnpm run docs:build`、`git diff --check` 通过；决策后阶段 4 登记与 A/D 实施按 `todo.md` 另行记录。
- 独立 Review Gate（docs-only 裁剪，V 跳过：无 UI 影响）Pass 后本地提交（中文 Conventional Commit，无 `!`/`BREAKING CHANGE`/`Breaking-Review`）。
- 本轮不 push、不发布、不触发 release/tag/镜像构建；后续实施阶段启动前需用户确认 §5 裁定项，并按项目规则完成实施前 git log 审计与 Review Gate。

## 7. 证据索引

- 仓库状态：`git rev-parse HEAD`/`origin/master` = `c73788f`；`git status --short` 空（评估前基线）；`git fetch --all --prune` 无更新。
- CI：`gh run list --branch master`（`c73788f` Test/Release/Run TODO success）；`Dependabot Updates` 既有 failure。
- PR/Issue/告警：`gh pr list --state open`（6 个 Dependabot PR；#3 mergeable 但 Test failure；其余 5 个 conflicting）；`gh api repos/CaoMeiYouRen/rss-impact-next/dependabot/alerts?state=open`（`domutils` 1 high + 2 medium，经 `stylelint-config-cmyr → postcss-html → htmlparser2` devDependencies）；Issue #31（bot 噪音）。
- 规划与证据：`docs/plan/{todo,backlog,roadmap,migration}.md`、`docs/plan/drafts/2026-12-25-page-fetching-fulltext-architecture.md`、`docs/plan/drafts/2026-12-24-phase3-admin-migration-delivery-implementation-plan.md` §7、`docs/usage.md` §3.5；`artifacts/review-gate/2026-12-24-phase3-3c.md`、`artifacts/review-gate/2026-12-25-phase3-3d.md`（本地留存）。
- `import 16MiB` 已闭环证据：`server/api/feeds/import.post.ts`（`requireAuth` 先于 body 读取）、`server/utils/body-limit-guard.ts` 与 `.test.ts`、`server/utils/body-limit.ts` 与 `.test.ts`。
