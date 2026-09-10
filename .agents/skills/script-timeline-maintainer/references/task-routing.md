# 任务路由

- 所有路由先读 `docs/CURRENT_STATE.md`。活动任务为“无”时只可分析或讨论；不得从索引、历史、OPEN、延后或候选项生成施工任务。
- 规划/讨论：不改生产代码。只有用户本轮明确授权建立任务时才创建 `OPEN` 记录；候选方向不是 backlog。
- 诊断：复现并解释根因；未同时要求修复时不改生产逻辑。发现问题不等于获得修复授权。
- 实现/修复：活动记录必须属于当前阶段、声明服务的核心理念、已登记且状态为 `IMPLEMENTABLE`。核心字段始终填写；数据、事务、横纵、布局和迁移字段按相关性填写。实施后追加逐文件清单和实际结果。
- 数据操作：parse/validate → preview plan → in-memory transaction → verify invariants → atomic persist；失败保持原状态。
- 完成：任务可把 `CURRENT_STATE.md` 切回活动任务“无”；不自动创建或启动下一任务。
- 发布/Git：本地修改不等于 Git 授权，只有当前任务明确要求才执行写操作。
