# RSS Impact Next Agent Teams 使用模板

## 1. 目标

为本项目提供一套“精简可落地”的 Agent Teams 协作模型：

- 必选：Lead、Developer、Test Engineer、Code Auditor

## 2. 推荐团队结构

### 2.1 标准四角（默认）

- `Lead`：`@full-stack-master`
- `Developer`：`@developer`
- `Test`：`@test-engineer`
- `审查`：`@code-auditor`

适用：常规功能开发、跨前后端联调、测试侧负责端到端（含 UI）验证。

## 3. 角色职责划分

### Lead（团队负责人）

负责：

1. 需求拆解、任务分配、依赖管理
2. 规划/文档/验收闭环
3. 确认审查结论并决定是否放行

不下放给队友：

- `docs/plan` 状态同步
- 最终验收结论

### Developer（开发者）

负责：

1. 页面/API/服务层实现与联调
2. 本地最小可运行验证

交付后必须移交：

- `@test-engineer` 做定向测试与端到端测试（含真实浏览器 UI 验证）
- `@code-auditor` 做独立审查

### Test Engineer（测试工程师）

负责：

1. 针对改动做定向测试、失败路径覆盖与端到端验证
2. 输出回归风险与建议测试范围

测试策略：

- 默认定向测试
- 全量测试仅在“高影响改动”或“合并到 master 前”执行

### Code Auditor（审查员，必选）

负责：

1. 独立质量审查（静态检查、安全规则、规范一致性）
2. 对业务代码改动与新增测试用例执行强制审查
3. 对代码质量、代码风格、规划落实情况做一致性检查

可跳过条件：

- 仅文档改动，且不涉及任何代码文件

## 4. 启用方式

### 4.1 环境变量

在本地环境设置：

`CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS=1`

### 4.2 会话内创建（推荐）

示例提示词：

```text
创建一个 agent team：
- Lead 使用 @full-stack-master
- Developer 使用 @developer
- Test 使用 @test-engineer
- Auditor 使用 @code-auditor

规则：
1) Lead 负责规划、文档、验收；
2) Developer 完成开发后交 Test 做定向+E2E，再交 Auditor 审查；
3) 默认定向测试，仅在高影响改动或合并 master 前做全量测试；
4) 业务功能改动和新增测试用例必须审查；仅文档改动可跳过审查。
```

## 5. 任务切分建议

1. 每个队友保持 3~6 个任务。
2. 任务采用 `pending / in_progress / completed`。
3. 强依赖任务使用 `blockedBy` 标记。
4. 长任务按“可验证里程碑”拆分，避免一次性大交付。

## 6. 非目标

1. 当前不引入独立设计师角色。
2. 不将顺序型小任务强行并行化。
