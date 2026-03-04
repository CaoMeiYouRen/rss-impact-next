---
name: squash
description: 分析分支提交并压缩整理历史，保持语义清晰且可回退。
version: 1.0.0
author: GitHub Copilot
appliesTo: "**/*"
---

# Squash（历史整理）技能

## 目标

- 将当前分支迭代性提交整理为更清晰的逻辑提交单元。
- 在用户确认前，不修改原分支历史。

## 强制规则

1. 禁止在默认分支（`main/master`）执行。
2. 用户可见文本统一使用中文。
3. 第 1、2 步与第 3 步 Phase A 连续执行，不中途征询确认。
4. 必须在 Phase B 停止并让用户确认后，才能替换原分支历史。
5. 禁止使用强推；若必须强推才可同步远端，则仅提示，不执行。

## 第 1 步：确定范围

先清理历史遗留临时分支/工作树（`squash-tmp-{branch_name}`）。

根据 `$ARGUMENTS` 解析 `{squash_base}` 与 `{squash_end}`：

| 参数模式 | `{squash_base}` | `{squash_end}` |
|---|---|---|
| 空参数 | 远端跟踪点（若无则退化到与默认分支的 merge-base） | `HEAD` |
| `branch` 关键字 | 当前分支与默认分支的 merge-base | `HEAD` |
| 分支名 | 该分支与默认分支的 merge-base | 该分支 `HEAD` |
| 单个 commit | `<commit>~1` | `HEAD` |
| commit range | `<older>~1` | `<newer>`（必要时自动交换顺序） |

若为空参数且 `HEAD` 与远端跟踪点一致（无新增提交），直接结束。

收集提交列表：

```bash
git log --first-parent --stat=200 --format="---commit%nH: %H%nP: %P%nS: %s" {squash_base}..{squash_end}
```

随后立即生成“按时间正序（最旧在前）”的编号表，作为后续唯一索引。

## 第 2 步：分析与计划

仅基于第 1 步提交表（标题 + 文件列表）分析，不读取文件内容。

分组规则（满足任一即可合并）：

1. 文件重叠率 ≥ 30%。
2. 提交主题相近或明显属于后续修补（如 `fix`、`wip`、`update`、测试补丁）。

约束：

- 不跨 `[merge]` 提交分组。
- 不重排提交顺序，只允许相邻分组。

同时检查未分组提交的信息质量，标记需 `reword` 的提交。

若既无 squash 也无 reword，直接告知“历史已足够干净”并结束。

否则输出执行计划（仅内部准备，不对用户展示完整细节）：

- `[keep]`
- `[reword]`
- `[squash]`
- `[merge]`

并准备报告：`原提交数 -> 目标提交数`。

## 第 3 步：执行与替换

### Phase A：在临时工作树构建新历史

1. 记录原分支 upstream 信息（用于后续恢复）。
2. 以 `{squash_base}` 创建临时工作树与临时分支（命名：`squash-tmp-{branch_name}`）。
3. 按时间正序执行计划：
   - `[keep]`：`cherry-pick --allow-empty`
   - `[reword]`：`cherry-pick --allow-empty` 后改提交信息
   - `[squash]`：逐个 `cherry-pick` 后 `reset --soft` 合并为单提交
   - `[merge]`：使用 `git commit-tree` 重建 merge 结构
4. 冲突处理：默认采用 `theirs` 继续，失败则清理临时资源并中止。
5. 完整性校验：临时分支树必须与 `{squash_end}` 一致；若不一致则中止。
6. 若原分支在分析后又新增提交，追加 cherry-pick 到临时分支并再次校验。

### Phase B：强制确认

在修改原分支前，必须：

1. 向用户展示 squash 摘要（提交数变化 + 关键分组结果）。
2. 通过交互选项询问：`Confirm` / `Discard`。
3. 等待用户响应。

若用户选择 `Discard`，清理临时资源并结束。

### Phase C：替换原分支

仅在用户 `Confirm` 后执行：

1. 移除临时工作树。
2. 使用 `git update-ref` 将原分支指针移动到临时分支 `HEAD`。
3. 删除临时分支。
4. 若原分支有 upstream，恢复 upstream 绑定。

输出：`Squash 完成：{original_count} -> {new_count}`。

### Phase D：是否推送

仅在“可普通推送（不需要 force）”时，询问用户是否立即 `git push`。

- 可推送条件：
  1. 分支存在 upstream。
  2. 原远端跟踪点是新 `HEAD` 的祖先。

若不满足条件，不提供推送选项，直接结束。

## 质量要求

- 新提交信息必须符合 Conventional Commits。
- 不得混入超范围改动，不得更改工作区未提交内容。
