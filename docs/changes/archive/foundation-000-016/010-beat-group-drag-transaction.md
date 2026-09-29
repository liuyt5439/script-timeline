# 010：时间点分组平移事务

状态：DONE
类型：FIX
所属阶段：Harness V1 交互事务特征化
服务的核心理念：横纵分组移动遵循同一事务契约并保护手工布局。
最后核对：2026-09-06 / `62b9068` + 001–009 working tree

## 用户任务

让时间点分组色带平移遵循与单 beat 相同的预览、一次提交、Escape 取消和零位移不入历史规则。

## 现状与复现

- 分组 mousedown 后 mousemove 只预览 band 位置，mouseup 调用一次 `Store.mutate(moveBeatGroup)`。
- 没有 Escape 监听，取消后 mouseup 仍提交。
- mouseup 即使零位移也调用 mutate，产生空历史。
- 锁定分组在 mousedown 入口已阻止平移。

## 本次决定

为单次分组拖动建立统一 cleanup、原始 band 坐标和最终 delta。Escape 恢复 band 并零提交；mouseup 仅在有效非零 delta 时提交。正常 `moveBeatGroup` 计算不变。

## 修改范围

- `js/timeline.js`：分组色带拖动事务。
- 新增/扩展真实 `index.html` 横纵分组拖动测试。
- 接入汇总检查并更新文档。

## 非目标

不改变分组创建、成员、锁定、拉伸、moveBeatGroup/ripple 算法、beat/gap 或事件块拖动。

## 受影响数据与兼容夹具

测试内构造四个 beat，其中中间连续节点属于固定分组，并保留组外后续节点；仅临时 userData。

## 允许的规范化变化

无。

## 事务与撤销边界

mousemove 仅 band DOM；mouseup 一次历史；Escape/零位移零历史；undo/redo 还原组前 gap、成员及后续节点。

## 横纵要求

h/v 同一语义断言。

## 手工意图保护

不改 block/link/yOff/轨道尺寸；取消恢复 band 原样式。

## 验收步骤

1. 横纵分组平移预览不改 Store/历史，mouseup 一次提交，组成员与后续节点按 ripple 移动。
2. undo/redo 语义字段可逆且恰好一条历史。
3. Escape 后 band/Store/历史恢复，残留 mouseup 不提交。
4. 拖出再回原位不提交。
5. 锁定分组仍不预览、不提交；完整汇总全绿。

## 失败与回滚方式

恢复分组 mousedown 区块；移除对应测试与文档，保留 008–009 beat 拖动修复。

## 实际结果

- 分组 band 拖动新增统一 cleanup、原始轴向样式/opacity 和最终 delta。
- Escape 恢复 band 样式并移除本次 move/up/keydown；残留 mouseup 不提交。
- mouseup 只在最终 delta 非零时一次调用 `Store.mutate(moveBeatGroup)`；拖出再回原位零历史。
- 锁定分组不启动拖动；正常 moveBeatGroup/ripple 与组内拉伸规则未变。
- 新增真实 `index.html` 横纵测试，四 beat 中间分组并保留组外后续节点；验证预览、成员/后续 ripple、单一 undo/redo、Escape、回原位和 locked。
- 2026-09-06 完整汇总检查全部通过。

## 具体改动清单

| 文件/数据 | 修改位置 | 改前 | 改后 | 原因 |
|---|---|---|---|---|
| `js/timeline.js` | 分组 band 拖动 | 无取消、零位移入历史 | cleanup、Escape、有效 delta 提交 | 事务一致 |
| `tests/beat-group-drag-transaction-test.js` | 真实入口横纵 | 无 | 分组完整事务与 locked | 垂直验收 |
| `run-checks.ps1` | 汇总检查 | beat 拖动测试 | 增加分组拖动测试 | 防止漏跑 |
| `docs/TESTING.md`、本记录、索引、当前状态 | 测试与交接 | 009 状态 | 登记 010 结果 | 文档同步 |

## 审查提示

- 最需要复核：Escape 后 mouseup 失效；组外后续节点也随正常 ripple；零位移不产生历史。
- 未改变但易误解：预览仍只移动色带，不预览所有 beat marker。

## 遗留 OPEN 项

- 事件块拖动事务与取消。
- window blur/捕获丢失。

## Git 授权

允许修改本地文件并运行测试；无 commit/push、切换分支或其他 Git 写操作权限。
