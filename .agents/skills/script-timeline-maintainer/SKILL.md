---
name: script-timeline-maintainer
description: 安全地规划、修改、测试或交接“剧本时间轴”项目。涉及该仓库的功能开发、重构、修复、数据迁移、测试、工程文档或维护规划时使用；不用于编写或评价剧本内容。
---

# 剧本时间轴维护工作流

目标：在保护旧数据和作者手工意图的前提下，以可回滚的垂直切片持续改进项目，并给下一任 Codex 留下可直接接续的工程状态。

## 路由

1. 先读仓库 `AGENTS.md`、`docs/PROJECT.md`、`docs/CURRENT_STATE.md`。
2. 读取 `docs/changes/INDEX.md`，查找状态为 `IMPLEMENTABLE` 的当前改动记录。
3. 根据任务选择参考：数据读 `docs/DATA_CONTRACT.md`；时间轴交互读 `docs/INTERACTION_CONTRACTS.md`；重构读 `docs/ARCHITECTURE.md`；测试读 `docs/TESTING.md` 和 [references/verification.md](references/verification.md)。
4. 新实施任务读 [references/task-routing.md](references/task-routing.md)，使用 [assets/change-record-template.md](assets/change-record-template.md)；文档维护读 [references/documentation.md](references/documentation.md)。
5. 运行 `scripts/audit-project.ps1` 获取只读基线；执行当前 Node 检查可运行 `scripts/run-checks.ps1`。

## 工作规则

- 只要求分析、诊断或规划时，不修改生产代码。
- 要求实现时，只处理当前明确的垂直切片；没有改动记录就先建立并在索引登记。
- 从代码可查明的事实自行审计；只有会改变产品语义、持久化、迁移、删除或横纵要求的选择才询问用户。
- 范围外问题写入“遗留 OPEN 项”，不顺手修复。实际修改时同步维护记录中的文件清单、行为变化和回滚步骤。
- 修改前保护既有 dirty worktree；修改后按测试文档验证并更新交接文档。
- 不因任务完成推断 Git 授权。

## 停止条件

改变 beat/gap 意义、schema 主版本、删除级联、真实数据迁移、其他引擎或明确非目标时，停止生产修改并请求裁决。无法证明数据可恢复、文档冲突无法消解或测试只能复制实现时也必须停止。
