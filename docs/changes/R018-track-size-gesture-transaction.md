# R018：轨道尺寸手势事务

状态：DONE
类型：FIX
所属阶段：架构边界渐进迁移
服务的核心理念：保护作者手工布局，一次意图一次事务；预览不写作品，取消零变化。
最后核对：2026-09-17 / 504796a + R001–R017 working tree

## 用户任务

修复阶段审计确认的轨道尺寸手势问题；后续领域写模型等切片本轮只规划。

## 现状与复现

bindTrackResize 在 mousedown 时记录历史，mousemove 改 t.laneH/laneW；横纵均复现 Escape 不恢复、零位移污染历史。

## 本次决定

用临时 UI 预览尺寸驱动真实轨道和连线渲染；结束时仅实际变化一次 mutate。独立 session 契约负责 preview/finish/cancel；Escape、blur、活动文件切换和布局/数据变化取消并清理监听。原有尺寸上下限和自动撑开布局保留。

仅左键启动尺寸手势，避免右键菜单意图留下拖动监听；真实横纵矩阵包括非左键零变化。

## 修改范围

js/tracks.js；轨道尺寸 session 直接契约及横纵真实入口测试、注册和测试说明；用户说明/内置日志/CHANGELOG、旧任务结论澄清、架构事实与任务状态。

## 非目标

不修改事件块尺寸、时间比例、其他拖动算法、schema、gap/pos 或引擎语义；不把其他手势的 window blur 延后项顺手迁移；不触碰真实作品。

## 验收步骤

1. 直接契约验证预览零 commit、正常 finish 一次、取消和残留 finish 零 commit、零位移/回原位、上下限。
2. 横纵真实入口比较完整作品与存储：预览不写、连线同步、mouseup 一次提交、undo/redo 可逆、Escape/blur/切换零残留。
3. 零位移不创建历史；待执行自动保存不能保存预览尺寸；稳定 ID、正文、引用、未知字段和布局保持。
4. 完整 RequireUi 回归、严格审计和差异检查通过。

## 失败与回滚方式

保存受影响已有文件到 .maintenance-backups/2026-09-17/R018；恢复本切片文件，移除两组新测试及登记，回滚对应说明和状态。该副本保留 R015–R017；无需作品迁移。

共享 App/注册/说明只撤回轨道尺寸部分，保留最终加载保护提示及其他修复；具体责任块见 `.maintenance-backups/2026-09-17/README.md`。

## Git 授权

仅本地修改与只读检查，无 Git 写操作授权。

## 中等切片检查

- 完整边界：横纵轨道尺寸的预览、提交、取消和清理。
- 真实入口：侧栏/轨道/纵向表头的已有尺寸手柄。
- 直接契约：生产 createTrackResizeSession 工厂。
- 兼容回归：真实横纵轨道/事件块/连线与既有手势测试。
- 独立回滚：R018 前副本。
- 独立原因：该 UI 手势拥有单独回滚边界，不能与持久化或普通编辑修复捆绑。

## 横纵要求

同一固定矩阵分别验证 laneH 与 laneW；尺寸上限、最小撑开、手工布局及连线几何均保持旧规则。

## 实际结果

直接 session 四项契约与真实横纵预览/提交/取消/切换全部通过，完整回归 29 PASS / 0 FAIL / 0 SKIP；活动态严格审计 23 PASS / 0 WARN / 0 FAIL。旧任务结论以范围更正/后续修正追加，归档地基记录未改动；后续 R019–R021 仅 OPEN 规划。

## 具体改动清单

- js/tracks.js：createTrackResizeSession、临时视图尺寸、一次提交、监听与切换/失焦取消。
- tests/track-resize-session-test.js、tests/track-resize-transaction-test.js：直接契约和真实横纵矩阵。
- run-checks.ps1、TESTING、ARCHITECTURE：注册与事实。
- js/app.js、CHANGELOG、使用说明：轨道尺寸说明与内置日志。
- R001/R002/R006/R007/R008/R011/R013/R014：验证范围及后续契约澄清。
- CURRENT_STATE、INDEX、DECISIONS、R019–R021：本轮交接、修复决策与不执行的候选合同；当前活动任务恢复为无。

## 遗留 OPEN 项

其他手势的 blur/捕获丢失清理、资料筛选/检索 UI 完整矩阵、escape 设计/试玩及长期大作品输入性能仍未验证，不以本轮 PASS 推断完成。
