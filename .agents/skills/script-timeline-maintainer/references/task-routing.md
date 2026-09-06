# 任务路由

- 规划/讨论：只更新总纲、决策或改动记录；候选方向不是 backlog。
- 诊断：复现并解释根因；未同时要求修复时不改生产逻辑。
- 实现/修复：必须有已登记且状态为 `IMPLEMENTABLE` 的改动记录，包含任务、范围、非目标、数据、事务、横纵、验收和回滚；实施后追加逐文件清单和实际结果。
- 数据操作：parse/validate → preview plan → in-memory transaction → verify invariants → atomic persist；失败保持原状态。
- 发布/Git：本地修改不等于 Git 授权，只有当前任务明确要求才执行写操作。
