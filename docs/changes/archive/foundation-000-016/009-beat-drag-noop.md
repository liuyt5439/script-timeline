# 009：时间点无效拖动不入历史

状态：DONE
类型：FIX
所属阶段：Harness V1 交互事务特征化
服务的核心理念：无效操作不污染历史，作者意图和撤销结果保持可预测。
最后核对：2026-09-06 / `62b9068` + 001–008 working tree

## 用户任务

消除时间点拖动中“最终数据没有变化但仍产生预览和 undo 项”的无效事务。

## 现状与复现

- ripple/linked 下第一个 beat 的持久位置是原点；`moveBeat` 对 ripple 原点直接返回 false。
- independent 模式的 `moveBeat` 对所有 beat 返回 false。
- UI 仍为这些情况安装拖动监听、移动 marker，mouseup 外层调用 `Store.mutate`；即使内部返回 false，历史快照和 touch 已发生。
- 可移动节点拖回原位或被 clamp 到原位时也可能产生空历史。

## 本次决定

拖动开始时阻止明确不可移动的原点/independent 会话；可移动会话在 mouseup 使用已 clamp 的最终预览位置，若与起点无有效差值则只 cleanup，不调用 `Store.mutate`。

## 修改范围

- `js/timeline.js`：beat 拖动可提交性/no-op 判断。
- 扩展横纵真实入口测试覆盖原点、independent、拖回原位。
- 更新汇总与工程文档。

## 非目标

不改变可移动 beat 的 ripple/linked 计算、MIN_GAP、原点定义、模式切换、提示文案或其他拖动。

## 受影响数据与兼容夹具

复用 008 测试内三 beat 数据；只写临时 userData。

## 允许的规范化变化

无。

## 事务与撤销边界

不可提交或最终零位移：零预览持久变化、零 Store、零历史。正常提交和 Escape 继续遵循 008。

## 横纵要求

h/v 使用同一断言。

## 手工意图保护

不触碰 block/link/yOff/轨道尺寸。

## 验收步骤

1. 横纵 ripple 原点拖动不改变 marker/Store/历史。
2. 横纵 independent 第二节点拖动不改变 marker/Store/历史。
3. 可移动第二节点拖出再回原位后 mouseup，不产生历史。
4. 008 正常提交与 Escape 回归保持通过；完整汇总全绿。

## 失败与回滚方式

恢复 `timeline.js` 009 guard/no-op 判断和测试扩展；保留 008 Escape cleanup。

## 实际结果

- 原点或 independent 模式仍允许选择，但不安装拖动监听，不产生 marker 预览或历史。
- 可移动会话记录最后一次 clamp 后的 `finalPos`；mouseup 以该位置提交，与预览一致。
- 最终位置与起点差小于阈值时只 cleanup，不调用 `Store.mutate`。
- 008 横纵测试扩展覆盖 ripple 原点、independent 第二节点、拖出再回原位；三者 DOM/Store/历史均不变。
- 正常横纵提交、单一 undo、redo 和 Escape 取消回归全部保持通过。
- 2026-09-06 完整汇总检查全部通过。

## 具体改动清单

| 文件/数据 | 修改位置 | 改前 | 改后 | 原因 |
|---|---|---|---|---|
| `js/timeline.js` | beat 拖动开始/提交 | 不可移动仍预览并产生空历史 | 可提交 guard、clamp finalPos、零位移不提交 | 事务准确性 |
| `tests/beat-drag-transaction-test.js` | 横纵真实入口 | 正常/取消 | 增加原点/independent/回原位 | 回归保护 |
| `docs/TESTING.md`、本记录、索引、当前状态 | 测试与交接 | 008 状态 | 登记 009 结果 | 文档同步 |

## 审查提示

- 最需要复核：linked 原点既有持久结果不被误改；mouseup 使用 clamp 后位置；正常拖动仍一条历史。
- 未改变但易误解：原点与 independent 仍可被选择，只是不启动无效拖动。

## 遗留 OPEN 项

- 分组/事件块 no-op 与取消。
- window blur/捕获丢失。

## Git 授权

允许修改本地文件并运行测试；无 commit/push、切换分支或其他 Git 写操作权限。
