# 011：事件块拖动事务与取消

状态：DONE
类型：FIX
所属阶段：Harness V1 交互事务特征化
服务的核心理念：事件块预览、提交、取消和锚定恢复必须原子且可撤销。
最后核对：2026-09-09 / `62b9068` + 001–010 working tree

## 用户任务

让事件块拖动遵循与 beat（008）和分组（010）相同的事务规则：预览仅改 DOM、一次提交、Escape 取消、零位移不入历史。

## 现状与问题

- `tracks.js` 261–414：事件块 mousedown → mousemove → mouseup 流程。
- mousemove 期间直接修改 `b.yOff`（第 350 行），写入持久字段——这是预览阶段不应有的副作用。
- 没有 Escape 监听；用户拖到一半想取消只能把块拖回原位。
- mouseup 即使零位移也会进入 Store.mutate 分支（虽然有 `0.001` 阈值保护时间轴方向，但 yOff 纵向拖不到 1 像素也仍可能触发空提交）。
- 对照 008 beat 和 010 分组的 cleanup 模式，事件块缺失相同机制。

## 本次决定

1. 引入 `cleanup(restore)` + `finished` / `canceled` 守卫，Escape 触发 `cleanup(true)` 恢复所有 DOM 和临时字段。
2. mousemove 期间 yOff 预览只改 DOM 样式，**不写 `b.yOff`**；mouseup 时才在 mutate 回调里一次写入。
3. mouseup 在 `cleanup(false)` 后检查 `canceled`；如已取消，不提交。
4. 零位移（横向时间差 + 纵向 lane 差 + yOff 差全为零）不调用 Store.mutate，不产生历史。
5. stretchMode 且有 anchor 时，anchorEl 预览样式也需在 cleanup(true) 时恢复。

## 修改范围

- `js/tracks.js`：事件块拖动 mousedown 区块（约 261–414 行），加入 cleanup/keydown/canceled 机制；mousemove 中 yOff 改为纯 DOM 预览。
- 新增 `tests/block-drag-transaction-test.js`：真实 `index.html` 横纵测试，覆盖正常提交、Escape 取消、回原位零历史。
- `run-checks.ps1`：注册新测试。
- 本文件 + `INDEX.md` + `CURRENT_STATE.md`。

## 非目标

- 不改事件块边缘缩放（resize）事务——范围限于拖动移动。
- 不改 beat/group 拖动、ripple 算法、moveBeat/setBlockSpanRipple/moveBlockToPlayhead。
- 不改分道计算 `computeLanes`、连线、流布局。
- 不改多选逻辑（Ctrl/Shift/multiSelectMode）。
- 不新增 window blur / 捕获丢失处理。

## 受影响数据与兼容夹具

测试使用现有 `data-roundtrip-matrix.json` 夹具（已含 block、track、beat）。仅临时 userData。

## 允许的规范化变化

无。

## 事务与撤销边界

mousemove 仅 DOM；mouseup 一次历史；Escape / 零位移零历史；undo/redo 还原 block start/end/lane/yOff。

## 横纵要求

h/v 同一语义断言。

## 手工意图保护

不改 link/yOff 持久值（mousemove 不写 yOff）；取消恢复 DOM 原样。

## 验收步骤

1. 横纵事件块拖动预览不改 Store/历史，mouseup 一次提交。
2. undo/redo 语义字段可逆且恰好一条历史。
3. Escape 后 block DOM/Store/历史恢复，残留 mouseup 不提交。
4. 拖出再回原位不提交。
5. 锚定 stretchMode 下 Escape 也恢复 anchorEl 预览样式。
6. 完整汇总全绿（含所有现有测试不回退）。

## 失败与回滚方式

`js/tracks.js` 事件块 mousedown 区块恢复到改前版本（移除 `finished`/`canceled`/`cleanup`/`restoreDOM`/Escape 监听，mousemove 恢复写 `gb.yOff`）；删除 `tests/block-drag-transaction-test.js` 并从 `run-checks.ps1` 移除其注册。008–010 的 beat/分组修复不受影响，不涉及数据迁移。

## 实际结果

- 事件块 mousedown 区块新增 `finished`/`canceled` 守卫、`cleanup(restore)` 函数、`restoreDOM()` 函数和 `keydown` Escape 监听。
- mousemove 期间 yOff 预览仅改 DOM 样式，不写 `gb.yOff`；计算结果保存至 `lastShifted` 供 mouseup 使用。
- mouseup 先调用 `cleanup(false)`，再检查 `canceled`；已取消则不提交。
- 零位移（时间 + lane + yOff 全无有效差异）不调用 `Store.mutate`，调用 `restoreDOM()` 清理微小浮点误差。
- stretchMode 且有 anchor 时，`origAnchorStyle` 记录锚点原始样式，Escape 恢复。
- 新增真实 `index.html` 横纵测试，覆盖正常提交/undo/redo、Escape 取消、回原位零历史、锚定 stretchMode Escape 恢复。
- 2026-09-09 完整汇总检查全部通过（11 项）。

## 具体改动清单

| 文件/数据 | 修改位置 | 改前 | 改后 | 原因 |
|---|---|---|---|---|
| `js/tracks.js` | 事件块 mousedown 区块（261–462） | 无取消、yOff 写入持久字段、零位移可能入历史 | cleanup/keydown/canceled 守卫；mousemove 纯 DOM；restoreDOM 恢复 | 事务一致 |
| `tests/block-drag-transaction-test.js` | 真实入口横纵 | 无 | 正常提交/Escape/回原位/锚定 Escape 四场景 | 垂直验收 |
| `run-checks.ps1` | 汇总检查 | beat-group 拖动测试 | 增加 block 拖动测试 | 防止漏跑 |
| 本记录、索引、当前状态 | 文档 | 010 状态 | 登记 011 结果 | 文档同步 |

## 审查提示

- 最需要复核：mousemove 中 `gb.yOff` 不再被写入（改前是副作用源）；Escape 后 mouseup 失效；零位移调 `restoreDOM()` 而非 `Flow.render()`。
- 未改变但易误解：resize（边缘缩放）仍无 Escape，是后续切片。

## 遗留 OPEN 项

- 事件块边缘缩放事务与取消。
- window blur / 捕获丢失。

## Git 授权

允许修改本地文件并运行测试；无 commit/push、切换分支或其他 Git 写操作权限。
