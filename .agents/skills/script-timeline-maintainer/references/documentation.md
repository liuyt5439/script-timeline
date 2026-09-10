# 工程文档维护

权威职责和每轮最少更新集见仓库 `AGENTS.md`，本文件只提供更新路由：

- 产品使命、边界或长期原则变化 → `docs/PROJECT.md`。
- 当前结构、目标职责、依赖方向、阶段定义或重审条件变化 → `docs/ARCHITECTURE.md`。
- 当前阶段、活动任务、延后状态、工作树或验证事实变化 → `docs/CURRENT_STATE.md`。
- 数据契约 → `docs/DATA_CONTRACT.md`；交互语义 → `docs/INTERACTION_CONTRACTS.md`；测试入口 → `docs/TESTING.md`。
- 重要取舍 → `docs/DECISIONS.md`；已接受的机器可检偏差可用 `audit-ack: <id>` 声明。
- 用户可见变化 → `docs/CHANGELOG.md`；用户操作变化 → `docs/使用说明.md`。
- 新增、改名或删除文档 → 更新 `AGENTS.md` 根地图、`docs/changes/INDEX.md` 或对应历史目录 README。

改动记录既是实施前合同，也是实施后的审查与回滚包：保留起点，追加具体文件、实际行为、测试、偏差和精确回滚，不写调试流水。不要在 INDEX、CURRENT_STATE 和记录间复制动态状态；INDEX 的状态只是记录事实的派生摘要。每 3–5 个任务核对文档与代码，合并重复内容，将失效材料标为历史证据或 `SUPERSEDED` 并指向替代权威。
