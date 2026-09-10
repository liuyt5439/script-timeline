# 历史重构诊断与方案证据（docs/refactor/）

状态：HISTORICAL
负责范围：保存 2026-09-09 的诊断、旧方案与会话证据；不声明当前阶段、活动任务或施工授权
最后核对：2026-09-10 / `62b9068` + 001–015 working tree
权威来源：历史证据；当前产品、架构和动态状态分别以 `docs/PROJECT.md`、`docs/ARCHITECTURE.md`、`docs/CURRENT_STATE.md` 为准

## 这个目录是什么

本目录保存 Harness V2 重建前形成的架构诊断、Harness 缺口诊断、地基候选方案和会话留痕。它解释某些判断从何而来，但不是第二套正式台账，不与 `docs/changes/` 并行创建阶段、任务或授权。

Harness V2 的裁决优先于这里的旧方案：保留诊断事实和已验证脚本价值；不采用双台账、强制会话文件、裸 `git status` 范围守卫、全面冻结或指标硬门禁。

## 文件索引

| 文件 | 内容 | 状态 |
|---|---|---|
| [00-architecture-audit.md](00-architecture-audit.md) | 2026-09-09 架构只读诊断快照 | 历史证据；数字可能随代码变化 |
| [01-harness-gap-audit.md](01-harness-gap-audit.md) | 旧 Harness 机制缺口定位 | 历史证据；V2 已重新裁决 |
| [02-foundation-plan.md](02-foundation-plan.md) | 被部分采纳、部分否决的旧地基候选方案 | 非权威、非待执行计划 |
| [03-session-log-2026-09-09.md](03-session-log-2026-09-09.md) | 当日动作、验证与跑偏纠正留痕 | 历史证据，不是强制会话制度 |

## 使用规则

- 只有当前权威文档与代码发生具体冲突、且现有事实不足以裁决时，才定向回查这里的相关段落。
- 诊断数字可作趋势或热点证据，不单独决定拆分顺序、阶段通过或施工授权。
- 新阶段和任务只写入 `docs/ARCHITECTURE.md`、`docs/CURRENT_STATE.md` 与 `docs/changes/`，不在本目录追加第二套计划。
- 本目录文件中的命令、OPEN、建议、顺序和“下一步”都是历史上下文，不产生当前授权。

## 与 Harness V2 的关系

`AGENTS.md` 递归地图通过本 README 导航本目录。V2 的权威关系、阶段和台账规则不依赖本目录；删除不可访问的外部历史不会使 Harness 失效，但删除本目录文件前仍需遵守当前任务和 Git 权限。
