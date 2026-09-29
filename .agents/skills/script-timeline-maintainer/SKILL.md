---
name: script-timeline-maintainer
description: 安全地规划、修改、测试或交接“剧本时间轴”项目。涉及该仓库的功能开发、重构、修复、数据迁移、测试、工程文档或维护规划时使用；不用于编写或评价剧本内容。
---

# 剧本时间轴维护工作流

产品使命：这是本地优先、供个人长期使用的复杂视觉小说创作辅助工作台。底层重构要让局部功能容易理解、测试、增加、关闭和删除，同时长期保护作品数据与作者手工意图；垂直切片是渐进迁移的方法，不是项目目标，也不是自动续跑队列。

目标架构：UI、领域计算、事务和持久化职责清晰；timeline、escape 等引擎共享基础设施但保留各自语义；任何时刻保留可运行、可验证、可回滚的旧路径。具体职责和阶段只以 `docs/ARCHITECTURE.md` 为准。

长期规则、权威关系和 Git 边界在仓库 `AGENTS.md`。本 Skill 只负责执行路由、按需加载、停止条件和验证入口，不复制长期规则。

## 路由

1. 依次读仓库 `AGENTS.md`、`docs/PROJECT.md`、`docs/ARCHITECTURE.md`、`docs/CURRENT_STATE.md`。
2. 以 `CURRENT_STATE.md` 判断当前阶段和活动任务。活动任务为“无”时停止施工，不从 `INDEX.md`、编号、OPEN、候选或历史材料推断下一项。
3. 存在活动任务时，读取其 `docs/changes/RNNN-*.md` 和 `docs/changes/INDEX.md`；核对记录属于当前阶段、声明服务的核心理念，并在实施前达到 `IMPLEMENTABLE`。
4. 按任务加载：数据读 `docs/DATA_CONTRACT.md`；时间轴交互读 `docs/INTERACTION_CONTRACTS.md`；架构读 `docs/ARCHITECTURE.md`；测试读 `docs/TESTING.md` 和 [references/verification.md](references/verification.md)。
5. 新任务读 [references/task-routing.md](references/task-routing.md)，使用 [assets/change-record-template.md](assets/change-record-template.md)；文档维护读 [references/documentation.md](references/documentation.md)。
6. 运行 `scripts/audit-project.ps1` 获取只读基线；验证运行 `scripts/run-checks.ps1`。

## 工作规则

- 只要求分析、诊断或规划时，不修改生产代码；规划可以形成 `OPEN` 记录，但不会自动获得实施授权。
- 要求实现时，只处理 `CURRENT_STATE.md` 指定的活动任务；新记录必须由本轮用户授权建立并在索引登记，不能因“没有活动任务”自行生成。
- 从代码可查明的事实自行审计；只有会改变产品语义、持久化、迁移、删除或横纵要求的选择才询问用户。
- 范围外问题写入“遗留 OPEN 项”，不顺手修复。实际修改时同步维护记录中的文件清单、行为变化和回滚步骤。
- 从 R006 起默认按中等切片执行：一个完整职责/行为边界 + 至少一个真实生产调用者/入口 + 直接契约测试 + 兼容回归 + 独立回滚；纯 Harness/文档/决策任务以完整规则闭环替代生产调用者要求。
- 合并同目标、同风险、同回滚边界的相邻微改；不得为凑规模捆绑不同产品语义、数据迁移或独立回滚边界。微切片仅用于紧急安全、阻塞性 Harness、不可再合并的独立风险或用户明确要求。
- 任务完成后允许进入活动任务为“无”的空闲态；不得自动创建下一条产品任务。
- 结束、验证和 Git 规则见 `AGENTS.md`；本 Skill 不重复，也不因阶段完成推断授权。

## 停止条件

活动任务为空或与当前阶段不匹配时停止施工。改变 beat/gap 意义、schema 主版本、删除级联、真实数据迁移、引擎边界或明确非目标时，停止生产修改并请求裁决。无法证明数据可恢复、文档冲突无法消解、测试只能复制实现，或观察到无法归属的并发写入时也必须停止。
