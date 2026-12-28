# RSS Impact Next 文档总览

本目录用于沉淀 `rss-impact-next` 的项目规范、规划与使用文档，供开发者、协作者和 AI 代理统一遵循。

## 目录结构

- `plan/`：项目规划、路线图、当前待办与归档；`plan/drafts/` 存放未立项的规划草案。
- `standards/`：开发、测试、API、安全、文档、规划、Git、性能与 AI 协作规范（入口见 [规范索引](./standards/index.md)）。
- `design/`：架构设计、数据库设计、API 响应结构等设计文档；`design/drafts/` 存放未立项的设计草案。
- `guide/`：AI 协同开发等操作指南。
- `usage.md`：当前项目的使用与配置说明（持续更新）。

## 快速入口

- [规范索引](./standards/index.md)
- [项目路线图](./plan/roadmap.md)
- [迁移方案](./plan/migration.md)
- [当前待办](./plan/todo.md)
- [积压待办](./plan/backlog.md)
- [开发规范](./standards/development.md)
- [测试规范](./standards/testing.md)
- [API 规范](./standards/api.md)
- [文档规范](./standards/documentation.md)
- [安全规范](./standards/security.md)
- [规划规范](./standards/planning.md)
- [AI 协作规范](./standards/ai-collaboration.md)
- [AI 协同开发指南](./guide/ai-development.md)
- [生产旧库迁移 Runbook](./guide/migration-runbook.md)
- [凭据准备 Runbook（Auth0/OIDC 与旧 accessToken）](./guide/credentials-runbook.md)
- [使用与配置](./usage.md)

## 规划草案（方向已采纳，具体方案待确认）

- [新定位下的下一阶段规划候选（2026-12-20，方向已采纳）](./plan/drafts/2026-12-20-repositioning-next-phase-candidates.md)
- [四阶段实施方案（caomei-ui 1.9.0 接入与阶段 1 细化，2026-12-20）](./plan/drafts/2026-12-20-caomei-ui-1.9.0-four-stage-implementation-plan.md)
- [决策细化与 S1.0 / S1.1 实施就绪计划（2026-12-21）](./plan/drafts/2026-12-21-decision-options-and-s1-implementation-ready-plan.md)
- [阶段 2 实施规划：Hook 与自定义查询承接（草案，2026-12-21；已完成，2026-12-22）](./plan/drafts/2026-12-21-phase2-hook-custom-query-implementation-plan.md)
- [阶段 3 实施规划：残余收敛、管理端、账号补齐与旧库迁移交付（2026-12-24 已立项，2026-12-25 已完成收口）](./plan/drafts/2026-12-24-phase3-admin-migration-delivery-implementation-plan.md)
- [页面抓取与全文抓取分层架构（候选草案，2026-12-25；未启动）](./plan/drafts/2026-12-25-page-fetching-fulltext-architecture.md)
- [下一阶段规划评估（2026-12-26；草案，未立项）](./plan/drafts/2026-12-26-next-stage-planning-evaluation.md)
- [UI/UX 与 caomei-ui 迁移方案（2026-12-20）](./design/drafts/2026-12-20-ui-experience-redesign.md)

## 维护原则

1. 代码行为发生变化时，相关文档必须同步更新。
2. `todo.md` 仅保留当前迭代任务，已完成阶段迁移到 `todo-archive.md`。
3. 新功能先进入 `roadmap.md`，评估后再进入 `todo.md` 执行。
