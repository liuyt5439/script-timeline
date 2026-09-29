# 改动记录索引

状态：DECIDED
最后核对：2026-09-22 / 504796a + R001–R028、R030–R033 working tree；R029 仅 OPEN 规划

## 当前 R 纪元（重构与架构整改）

| 编号 | 状态 | 标题 | 基线 | 结果/下一步 |
|---|---|---|---|---|
| [R001](R001-ledger-reset-and-legacy-slice-audit.md) | DONE | 重启台账纪元与旧切片风险审计 | 504796a | 地基纪元 000–016 已归档；001–011 风险审计完成；活动任务重置为无 |
| [R002](R002-block-resize-transaction.md) | DONE | 事件块边缘缩放事务特征化与 Escape 取消 | 504796a | resize 事务完成；控制字符与状态漂移已修正；审计 21/0/0、自测 47 条、完整检查 13/0/0 |
| [R003](R003-workspace-persistence-boundary.md) | DONE | 工作区持久化适配器与兼容边界 | 504796a | 原始文本存储介质已与 Store 解耦；公开入口、schema、事务和用户数据语义不变；完整检查 14/0/0 |
| [R004](R004-edit-history-boundary.md) | DONE | 撤销重做栈内核与 Store 兼容边界 | 504796a | 历史容量与 undo/redo 转移已脱离 Store；快照、公开入口和事务语义不变；完整检查 15/0/0 |
| [R005](R005-event-bus-boundary.md) | DONE | Store 事件总线内核与兼容边界 | 504796a | 同步事件机制已脱离 Store；兼容入口、事件语义和业务触发点不变；完整检查 16/0/0 |
| [R006](R006-medium-slice-workspace-repository.md) | DONE | 中等切片规格与工作区 Repository 边界 | 504796a | 默认规格改为中等切片；七类持久化调用者迁移到 Repository；完整检查 17/0/0 |
| [R007](R007-edit-transaction-coordinator.md) | DONE | 编辑事务协调器与 Store 兼容边界 | 504796a | 四类修改、undo/redo、查询和清空已统一迁移；完整检查 18/0/0 |
| [R008](R008-edit-snapshot-port.md) | DONE | 作品编辑快照端口与事务接入 | 504796a | 捕获/恢复数据端口已接入全部事务；快照范围和可逆语义不变；完整检查 19/0/0 |
| [R009](R009-editor-session-boundary.md) | DONE | 编辑会话与选择状态边界 | 504796a | 选择/模式、三类临时写入口和两类生命周期重置已迁移；完整检查 20/0/0 |
| [R010](R010-timeline-query-boundary.md) | DONE | 时间轴只读查询边界 | 504796a | 集合/定位/范围/排序/标签/颜色查询已迁移；完整检查 21/0/0 |
| [R011](R011-workspace-navigation-boundary.md) | DONE | 工作区激活与文件切换边界 | 504796a | 活动对象与装载/切换生命周期已迁移；完整检查 22/0/0 |
| [R012](R012-outline-query-boundary.md) | DONE | 大纲层级只读查询边界 | 504796a | 层级/类型/颜色/排序查询已迁移；完整检查 23/0/0 |
| [R013](R013-workspace-save-coordinator.md) | DONE | 工作区保存协调边界 | 504796a | 自动/显式保存协调与失败反馈已迁移；完整检查 24/0/0 |
| [R014](R014-project-content-query-boundary.md) | DONE | 项目内容只读索引边界 | 504796a | 文件标签/资料定位/跨内容检索已迁移；完整检查 25/0/0 |
| [R015](R015-workspace-load-protection.md) | DONE | 工作区加载失败保护 | 504796a + R001–R014 | 原文保全、保存保护及恢复入口；完整检查 26/0/0 |
| [R016](R016-workspace-import-activation-safety.md) | DONE | 工作区导入激活原子性 | 504796a + R001–R015 | 先准备再提交，十四种异常候选与存档一致性通过；完整检查 26/0/0 |
| [R017](R017-edit-failure-and-exact-restoration.md) | DONE | 编辑失败恢复与精确快照 | 504796a + R001–R016 | 失败恢复作品、元数据与双栈；完整检查 27/0/0 |
| [R018](R018-track-size-gesture-transaction.md) | DONE | 轨道尺寸手势事务 | 504796a + R001–R017 | 横纵预览/提交/取消与切换清理完成；完整检查 29/0/0 |
| [R019](R019-timeline-edit-command-plan.md) | DONE | 时间点与分组编辑命令 | 504796a + R001–R018 | 模型与一次提交命令、真实横纵入口完成；完整检查 32/0/0 |
| [R020](R020-library-edit-command-plan.md) | DONE | 资料条目编辑与显式关联命令 | 504796a + R001–R019 | 模型/命令与真实资料编辑/检索/定位完成；完整检查 34/0/0 |
| [R021](R021-timeline-geometry-query-plan.md) | DONE | 时间轴坐标与几何查询边界 | 504796a + R001–R020 | Timeline/Tracks 共用只读查询；原 API/位置图兼容，完整检查 36/0/0 |
| [R022](R022-block-edit-command-plan.md) | DONE | 事件块锚定、范围与复合移动命令 | R001–R021 审查后规划 | 职责边界完成；完整检查 38/0/0 |
| [R023](R023-outline-edit-command-plan.md) | DONE | 已有大纲节点编辑、移动与着色命令 | R001–R021 审查后规划 | 职责边界完成；完整检查 40/0/0 |
| [R024](R024-timeline-render-coordination-plan.md) | DONE | 时间轴刷新编排与视图装配边界 | R001–R021 审查后规划 | 职责边界完成；完整检查 42/0/0 |
| [R025](R025-real-use-experience-plan.md) | DONE | 真实使用问题整改计划 | 2026-09-19 用户反馈及源码审查 | R030–R033 分别完成四项；旧 schema/归属保持兼容 |
| [R026](R026-outline-drop-lifecycle-plan.md) | DONE | 大纲拖放意图、事件归属与清理生命周期计划 | R025 DONE working tree | 直接 5 组、真实入口 60 条断言与 reload 通过 |
| [R027](R027-block-editor-command-plan.md) | DONE | 已有事件块编辑弹窗与原子提交命令计划 | R026 DONE working tree | 直接 14 组、真实横纵入口 97 条断言与 reload 通过 |
| [R028](R028-track-edit-command-plan.md) | DONE | 已有轨道属性、顺序与尺寸提交命令计划 | R027 DONE working tree | 直接 7 组、真实横纵 55 条、原尺寸事务回归通过 |
| [R029](R029-track-placement-query-plan.md) | OPEN | 事件排道与有效碰撞偏移只读查询计划 | R001–R024 审查后规划 | 原 R028 顺延；显式输入计算，自动结果不写回手工 lane/yOff |
| [R030](R030-link-label-following.md) | DONE | 连线标注跟随与手工位置保全 | 2026-09-22 用户启动 R025 | 旧 labelPos 形状保留；Flow 10 组、协调 8 组、真实入口 107 条通过 |
| [R031](R031-selected-range-spacing.md) | DONE | 所选时间区间目标间距 | R030 DONE working tree | 模型 32 项、命令 7 组、真实横纵 26 案例及保存重开通过 |
| [R032](R032-playhead-actions.md) | DONE | 播放头对齐所选块与强制居中 | R030–R031 DONE working tree | 几何 9 组、真实横纵双缩放 69 条断言通过 |
| [R033](R033-parallel-content-navigation.md) | DONE | 时间轴、资料库与文档平行内容导航 | R030–R032 DONE working tree | 资料/导航真实入口 46 条断言及 reload 通过 |

## 历史纪元归档

- [地基纪元 / Foundation Era (000–016)](archive/foundation-000-016/INDEX.md)：2026-09-06 至 2026-09-10 期间完成的 Harness V1、数据安全基线、交互事务特征化与 Harness V2 验收历史。

## 导航说明

- 状态列是对应记录状态的派生摘要；记录自身状态是权威。
- 当前项目级目标、阶段和活动任务只见 docs/CURRENT_STATE.md；本索引不声明“当前规划”，也不按编号推断下一任务。
- 历史纪元已封存归档，不作为自动续跑队列；归档记录不可作为当前活动任务。
- 当前整改任务以 R 开头编号（R001、R002……），编号仅供导航与追踪。

新增、改名、改变状态或完成记录时必须同步本索引。索引只写定位和状态，具体内容以对应编号文件为准。
