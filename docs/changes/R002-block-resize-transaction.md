# R002：事件块边缘缩放事务特征化与 Escape 取消

状态：DONE
类型：FIX
所属阶段：架构重构启动与基线
服务的核心理念：一次用户意图一次事务：预览不入历史，提交一次，取消零变化；保护作者手工布局。
最后核对：2026-09-12 / 504796a + R001 + R002 working tree

## 用户任务

为 js/tracks.js 中的事件块边缘缩放手势（bindResize）补齐 Escape 取消与统一 cleanup 机制，确保“预览仅改 DOM、mouseup 单次提交、Escape 取消零副作用、零位移不写历史”。

用户于 2026-09-12 明确确认 R002 产品修改已经获得授权，并授权把独立审查发现的文档控制字符、审计盲区和状态漂移修正继续追加到 R002，不新建台账记录。

## 现状与复现

- js/tracks.js 465–526：bindResize 监听 mousedown、mousemove、mouseup。
- 缺少 keydown 监听以响应 Escape。
- 缺少 finished / canceled 守卫与统一 cleanup 机制。
- 缩放中途按 Escape 无法恢复 DOM 尺寸与连线，且松开鼠标后仍会触发 Store.mutate 提交修改并污染历史。
- 拖出后移回原位缺少确定的 DOM 原样复原，微小浮点误差可能产生历史。
- 对照 008（时间点）、010（分组）、011（事件块拖动），bindResize 是本任务已检查的这组手势中缺失 Escape 取消的入口；该判断不包含轨道尺寸 bindTrackResize（2026-09-17 范围更正，修复见 R018）。

## 本次决定

1. 在 bindResize 内部引入 finished / canceled 守卫、origElStyle 快照与 restoreDOM() 函数；
2. 引入 cleanup(restore) 统一清理函数，Escape 时触发 cleanup(true) 恢复 DOM 样式并重新渲染 Flow 连线；
3. mouseup 在 cleanup(false) 后检查 canceled，已取消则中断不提交；
4. 范围变动 <= 0.001（零位移或拖回原位）时不调用 Store.mutate，调用 restoreDOM()，不产生历史；
5. 横向（h）与纵向（v）模式保持完全相同的事务与取消语义；
6. 新增真实 Electron 入口回归测试 tests/block-resize-transaction-test.js，并在 run-checks.ps1 与 docs/TESTING.md 中登记。

## 修改范围

- js/tracks.js：bindResize 函数（约 465–530 行）
- tests/block-resize-transaction-test.js：新增真实 Electron 测试
- .agents/skills/script-timeline-maintainer/scripts/run-checks.ps1：注册新测试
- docs/TESTING.md：登记新测试路径与说明
- docs/changes/INDEX.md：登记 R002
- docs/CURRENT_STATE.md：将当前活动任务设为 R002，完成后复原为无
- docs/changes/R002-block-resize-transaction.md：本记录
- docs/changes/R001-ledger-reset-and-legacy-slice-audit.md：机械修复转义造成的控制字符污染
- docs/changes/README.md、docs/changes/archive/foundation-000-016/INDEX.md：机械修复路径控制字符
- .agents/skills/script-timeline-maintainer/scripts/audit-project.ps1：增加 Markdown 非法控制字符检查
- .agents/skills/script-timeline-maintainer/scripts/test-audit-project.ps1：增加对应反例
- docs/CURRENT_STATE.md、docs/TESTING.md：同步验收与状态事实
- 重构方案V2.md：按用户明确要求删除无用途的提示词副本

## 非目标

- 不修改事件块拖动移动（bindDrag 已在 011 完成）；
- 不修改时间点或分组拖动逻辑；
- 不修改吸附对齐算法（snapUnit）或最小跨度（minDur）；
- 不修改分道计算与连线路由算法；
- 不修改持久化数据结构与 schema；
- 无 Git 提交、推送、分支操作授权。
- 验收修正不改变已经通过测试的 resize 产品行为和产品测试预期。

## 验收步骤

1. 横向与纵向事件块两侧边缘（start / end）缩放预览时仅改 DOM，不产生历史；
2. mouseup 正常提交，恰好产生一条历史，undo/redo 可逆；
3. 缩放中途按 Escape 恢复原样式，移除监听，后续 mouseup 不触发提交、零历史；
4. 缩放拉开后移回原位释放，恢复原样式，零历史；
5. 真实入口测试通过，无 console / page error；
6. run-checks.ps1 -RequireUi 13 组测试全部 PASS，audit-project.ps1 -Strict 绿灯。

## 失败与回滚方式

- 恢复 js/tracks.js 中 bindResize 至改前版本；
- 删除 tests/block-resize-transaction-test.js 并从 run-checks.ps1 和 docs/TESTING.md 移除；
- 恢复 docs/changes/INDEX.md 与 docs/CURRENT_STATE.md。

## Git 授权

默认只允许只读 Git 检查与本地文件修改；无 commit、push、branch 或其他 Git 写操作授权。

## 实际结果

1. 为 `js/tracks.js` 的 `bindResize` 成功接入 `finished`/`canceled` 守卫、`cleanup(restore)` 统一清理机制、`origElStyle` 快照与 `restoreDOM()` 函数；
2. 增加了 `keydown` 监听以响应 Escape，按下时调用 `cleanup(true)` 深度复原 DOM 尺寸并重新对齐 Flow 连线，设置 `canceled = true`；
3. `mouseup` 在 `cleanup(false)` 后拦截已取消状态，彻底阻止无效提交；
4. 范围变动 <= 0.001（零位移或拖回原位释放）时自动调用 `restoreDOM()` 清理微小浮点误差，不调用 `Store.mutate`，绝不污染历史；
5. 新增真实 Electron 入口回归测试 `tests/block-resize-transaction-test.js`，横向与纵向模式下测试均覆盖正常提交、undo/redo、Escape 取消、残留 mouseup 拦截、拖回原位零历史；
6. `run-checks.ps1 -RequireUi` 13 组测试（含全部 8 组真实 Electron 测试）全部通过；`audit-project.ps1 -Strict` 绿灯。
7. 用户确认 R002 产品修改已明确授权；本轮删除无用途的根目录提示词副本 `重构方案V2.md`，未撤销或改变 resize 行为。
8. 机械恢复 R001、台账 README 与归档 INDEX 中因转义产生的 28 个控制字符，包括 NUL、BEL、退格、换页、Tab 和孤立 CR；归档 000–016 原文件哈希保持与 `504796a` 完全一致。
9. 审计器新增 Markdown 非法控制字符检查：允许 UTF-8 与正常换行，拒绝其他 C0 控制字节；Harness 自测新增反例并扩展为 47 条断言。
10. 验收修正后 `audit-project.ps1 -Strict` 在活动态为 23 PASS / 0 WARN / 0 FAIL；非受限环境 `run-checks.ps1 -RequireUi` 仍为 13 PASS / 0 FAIL / 0 SKIP。

## 具体改动清单

| 文件/数据 | 修改位置 | 改前 | 改后 | 原因 |
|---|---|---|---|---|
| js/tracks.js | bindResize 函数 | 缺失取消守卫与 Escape 监听 | cleanup/Escape/canceled 守卫；零位移不入历史 | 事务一致 |
| tests/block-resize-transaction-test.js | 新增测试 | 无 | 覆盖横纵两向正常提交/Escape/回原位 | 真实入口验证 |
| .agents/skills/script-timeline-maintainer/scripts/run-checks.ps1 | uiTests 列表 | 7 组 UI 测试 | 增加 block-resize 测试（8 组） | 统一校验 |
| docs/TESTING.md | 测试说明 | 未提及 resize 测试 | 登记测试与断言 | 文档同步 |
| docs/changes/INDEX.md | 当前 R 纪元 | 仅 R001 | 登记 R002 | 台账同步 |
| docs/CURRENT_STATE.md | 当前活动任务 | 无 | 临时设为 R002，完成后重置为无 | 状态对齐 |
| R001、台账 README、归档 INDEX | 文本完整性 | 含转义产生的不可见控制字符 | 精确恢复缺失字符，非法控制字符归零 | 保证搜索、Markdown 与跨模型读取可靠 |
| `audit-project.ps1`、`test-audit-project.ps1` | 文档质量守卫 | 不检查 Markdown 控制字符 | 新增控制字符 FAIL 与反例自测 | 防止同类污染再次全绿 |
| `重构方案V2.md` | 根目录提示词副本 | 未跟踪、无正式职责 | 按用户要求删除 | 避免仓库根目录残留无权威副本 |

## 审查提示

- 最需要复核的行为：Escape 后元素尺寸恢复、连线重新对齐且松开鼠标绝不入历史；拖回原位不触发 Store.mutate。
- 未改变但容易被误认为改变的内容：吸附（snapUnit）与最小事件时长（minDur）保持原样不变。

## 遗留 OPEN 项

- window blur / 捕获丢失状态清理。
- 013 时间语义（gap/pos 与日历模式矛盾）保持延后。
- 当前 R001/R002 与台账纪元迁移仍在工作树中，尚未获得 commit/push 授权。
