# 008：时间点拖动事务与取消

状态：DONE
类型：FIX
所属阶段：Harness V1 交互事务特征化
服务的核心理念：一次用户意图一次事务，预览、提交和取消必须边界清晰。
最后核对：2026-09-06 / `62b9068` + 001–007 working tree

## 用户任务

从真实入口固定横向/纵向时间点拖动事务，并修复 Escape 取消后鼠标松开仍提交的问题。

## 现状与复现

- `bindBeat` 在 mousedown 捕获起点，mousemove 只改 marker DOM 作为预览，mouseup 才调用一次 `Store.mutate`。
- 当前没有 Escape 取消监听。拖动预览时按 Escape 不会清理 move/up；随后 mouseup 仍提交“移动时间点”。
- ripple 正常释放行为已有 Node 逻辑测试，但没有真实 DOM 横纵事务验证。

## 本次决定

在单次 beat 拖动会话内建立统一 cleanup；Escape 时移除本次监听、隐藏气泡、把参与预览的 marker 恢复到原位置，不调用 Store。mouseup 继续只提交一次。横纵共用同一实现。

## 修改范围

- `js/timeline.js`：beat 拖动 Escape 取消与预览恢复。
- 新增 `tests/beat-drag-transaction-test.js`，真实 `index.html` 覆盖横向和纵向。
- 接入汇总检查并更新测试/工程文档。

## 非目标

- 不改变 ripple/linked/independent 语义、gap/pos、拖动灵敏度、分组拖动、事件块拖动或其他快捷键。
- 不新增鼠标捕获、blur 取消或触屏 pointer 迁移。
- 不改变布局、数据格式、备份、删除或 Git。

## 受影响数据与兼容夹具

复用固定有效 timeline 夹具。只在临时 Electron userData 中操作。

## 允许的规范化变化

无新增 normalize。

## 事务与撤销边界

- mousedown：捕获数据与 DOM 基线，零历史。
- mousemove：仅 DOM 预览，Store/gap/pos/历史不变。
- mouseup：一次 `Store.mutate`，产生一个 undo 项；undo/redo 正反可逆。
- Escape：恢复 DOM、移除监听、零 Store/历史变化；之后的 mouseup 不得提交。

## 横纵要求

同一组断言分别在 h 与 v 执行；仅坐标轴和 marker selector 不同，数据结果一致。

## 手工意图保护

不触碰 block/link/yOff/轨道尺寸等布局；取消必须恢复所有 ripple 预览 marker。

## 验收步骤

1. 横向 mousedown→mousemove：marker 预览变化，beat 数据与历史不变；mouseup 后数据变化且只有一个 undo；undo/redo 可逆。
2. 横向 mousedown→mousemove→Escape→mouseup：marker 恢复，数据与历史始终不变。
3. 切换纵向，重复相同提交与取消断言。
4. 检查 ripple 后续 marker 预览/恢复、console/page/load error、超时和退出码；完整汇总检查通过。

## 失败与回滚方式

恢复 `timeline.js` 拖动监听区块；移除测试与汇总入口；无迁移和真实数据影响。

## 实际结果

- beat 拖动会话新增统一 cleanup，正常 mouseup、Escape 都移除本次 move/up/keydown 监听并隐藏气泡。
- Escape 深度恢复本次 ripple 预览涉及的所有横向/纵向 marker，不调用 Store；取消后的残留 mouseup 不提交。
- 正常 mouseup 保持原 target/clamp/ripple 计算并只调用一次 `Store.mutate`。
- 新增真实 `index.html` 横纵测试：第二节点与后续节点预览只改 DOM，提交恰好一个 undo，语义快照 undo/redo 可逆；Escape 完整恢复且历史为空。
- 测试使用临时 userData、安全清理、console/page/load error、20 秒超时和退出码。
- 2026-09-06 完整汇总检查全部通过。

## 具体改动清单

| 文件/数据 | 修改位置 | 改前 | 改后 | 原因 |
|---|---|---|---|---|
| `js/timeline.js` | `bindBeat` 拖动闭包 | 无取消监听 | 统一 cleanup、Escape 恢复预览 | 满足取消零变化 |
| `tests/beat-drag-transaction-test.js` | 真实入口横纵 | 无 | 预览/提交/取消/undo/redo | 垂直验收 |
| `run-checks.ps1` | 汇总检查 | 四个 Electron 测试 | 增加 beat 拖动事务测试 | 防止漏跑 |
| `docs/TESTING.md`、本记录、索引、当前状态 | 测试与交接 | 007 状态 | 登记 008 范围和结果 | 文档同步 |

## 审查提示

- 最需要复核：Escape 后残留 mouseup 不提交；cleanup 只移除本次闭包监听；ripple 所有预览 marker 恢复。
- 未改变但易误解：正常 mouseup 的 target/clamp/ripple 计算不变。

## 遗留 OPEN 项

- 分组和事件块拖动取消。
- window blur/捕获丢失。
- 连续文本撤销粒度。
- 固定原点和 independent 模式仍会显示无效预览并产生空历史。

## Git 授权

允许修改本地文件并运行测试；无 commit/push、切换分支或其他 Git 写操作权限。
