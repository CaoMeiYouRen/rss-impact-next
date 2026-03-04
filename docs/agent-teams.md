# RSS Impact Next Agent Teams 指南

## 1. 目标

在复杂任务中引入多智能体并行协作，降低单会话上下文压力，提高交付稳定性。

## 2. 推荐团队结构

### 2.1 默认结构（四角）

- Lead：`@full-stack-master`
- Developer：`@developer`
- Test：`@test-engineer`
- 审查：`@code-auditor`

## 3. 职责边界

### Lead

1. 负责拆解任务、管理依赖与验收标准。
2. 负责规划同步、文档更新与最终验收。

### Developer

1. 负责前后端实现与最小联调。
2. 完成后交由测试做定向+端到端验证，再进入审查。

### Test

1. 负责定向测试、失败路径覆盖与端到端验证（含真实浏览器 UI 验证）。
2. 仅在高影响改动或合并到 `master` 前执行全量测试。

### Code Auditor（必选）

1. 业务功能代码改动：必须审查。
2. 新增或修改测试用例：必须审查。
3. 审查范围包含安全、代码质量、代码风格、规划落实一致性。
4. 仅文档改动（不涉及任何代码文件）可跳过审查。

## 4. 启用方式

1. 本地设置环境变量：`CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS=1`
2. 会话中按自然语言创建团队并指定角色。

## 5. 推荐创建提示词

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

## 6. 参考

- [代理定义目录](../.github/agents)
- [项目内模板（仓库级）](../.github/agent-teams/README.md)
