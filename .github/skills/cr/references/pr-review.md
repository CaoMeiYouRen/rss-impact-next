# PR 审查

用于审查指定 PR（编号或 URL）。默认采用临时 worktree，保证审查基于 PR 分支真实代码。

## 参考文件

- `code-checklist.md`
- `doc-checklist.md`
- `judgment-matrix.md`
- `checklist-evolution.md`

## 第 1 步：准备 worktree

1. 从 `$ARGUMENTS` 提取 PR 编号。
2. 校验仓库归属，避免跨仓库误审。
3. 获取 PR 元信息：`headRefName`、`baseRefName`、`headRefOid`、`state`。
4. 若 PR 非 `OPEN`，终止。
5. 若当前本地分支与 PR 分支及 `HEAD_SHA` 完全一致，可复用当前工作区；否则创建临时 worktree：

```bash
git fetch origin pull/{number}/head:pr-{number}
git worktree add --no-track .cr-cache/pr-review-{number} pr-{number}
```

## 第 2 步：收集差异

1. 以 `baseRefName` 计算 merge-base。
2. 获取变更 diff；若过大，先 `--stat` 再按文件分块审查。
3. 拉取 PR 现有行级评论用于去重，避免重复评论。

若 diff 为空，结束并清理 worktree。

## 第 3 步：执行审查

1. 读取 PR 描述，核对“宣称目标”与“实际实现”是否一致。
2. 代码文件按 `code-checklist.md`，文档文件按 `doc-checklist.md`。
3. 对每个候选问题进行二次验证，只保留已确认问题。
4. 与已有 PR 评论去重。
5. 使用 `judgment-matrix.md` 过滤不值得报告的问题。

## 第 4 步：输出与可选提交评论

输出审查结果：

- 变更摘要（1 段）
- 总体评估（1 段）
- 已确认问题列表（或“未发现问题”）

若有问题，按如下格式列出：

`{序号}. [{风险}/{检查项}] 路径:行号 — 问题描述；建议修复`

可选：让用户勾选要提交到 PR 的问题，使用 `gh api` 创建行级评论。

若无问题，可选询问是否提交 `APPROVE` 评审；不自动执行合并。

## 第 5 步：清理

若创建了临时 worktree：

```bash
git worktree remove .cr-cache/pr-review-{number}
git branch -D pr-{number}
```

## 第 6 步：清单演进

若本次出现高频新问题模式，按 `checklist-evolution.md` 更新清单。
