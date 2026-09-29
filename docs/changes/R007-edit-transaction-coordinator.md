# R007：编辑事务协调器与 Store 兼容边界

状态：DONE
类型：ARCHITECTURE
所属阶段：架构边界渐进迁移
服务的核心理念：把一次意图的记录、执行、提交、撤销和重做编排从全局 Store 中分离，使事务可独立测试与替换，同时保持作品快照、数据安全和所有现有调用者兼容。
最后核对：2026-09-12 / 基线 504796a + R001–R006 working tree

## 用户任务

用户授权按 R006 起确立的中等切片规格继续整体重构。本任务迁移完整编辑事务编排边界，不改变产品功能或撤销语义。

## 现状与复现

- R004 已把 undo/redo 栈机制提取为不透明 `EditHistory`，但 Store 仍直接编排记录快照、执行回调、提交副作用、undo/redo 恢复和历史清空。
- `mutate` 与 `mutateLib` 重复“记录 → 执行 → touch”；`mutateSilent` 与 `mutateLibSilent` 重复“执行 → touch”；undo/redo 重复“检查 → 捕获当前 → 栈转移 → 恢复 → replay”。
- 工作区/文件切换直接调用历史栈 `clear`，`canUndo` / `canRedo` 也直接查询历史栈。
- UI、timeline、tracks、flow、library、outline、notes 和 escape 已有大量真实 `Store.mutate*` 调用者，完整回归测试覆盖主要事务路径。

## 本次决定

1. 新增 `EditTransactions` application 协调器，组合不透明历史栈与调用者提供的 capture、restore、commit 和 replay 端口。
2. 协调器拥有有历史执行、静默执行、undo、redo、clear 与可用性查询的固定顺序；作品快照内容、规范化、时间戳、保存和事件副作用仍由 Store 注入。
3. 一次迁移 `mutate`、`mutateSilent`、`mutateLib`、`mutateLibSilent`、`undo`、`redo`、`canUndo`、`canRedo` 以及工作区/文件切换清空的真实实现。
4. 保持有历史操作在业务回调前记录快照并清空 redo；静默操作不记历史；空 undo/redo 不捕获快照、不执行恢复或副作用。
5. `Store.*` 公开入口、参数、返回语义与全部 UI/领域调用者保持不变。

## 中等切片检查

- 完整职责或行为边界：一次编辑意图从记录、执行、提交到 undo/redo replay 的 application 编排。
- 真实生产调用者/入口：四个 mutate 入口、undo/redo、canUndo/canRedo、setWorkspace 与 setActiveFile。
- 直接契约测试：有历史/静默顺序、undo/redo 对称恢复、空操作、clear/query 和回调参数透传。
- 兼容回归：正文、资料库、大纲、导入历史、保存反馈及时间点/分组/事件块横纵事务。
- 独立回滚：恢复 Store 对 EditHistory 的直接编排，移除协调器装配与测试。
- 为什么不应再拆小或与其他任务合并：这些入口共享同一事务顺序与回滚边界，拆开会形成双重事务真值；快照内容和领域命令属于不同风险边界，不并入。

## 修改范围

- `js/edit-transactions.js`：新增事务协调器。
- `js/store.js`：装配协调器并迁移四类修改、undo/redo、查询和清空实现。
- `index.html`、`tests/_smoke*.html`：在 Store 前显式装载协调器；历史 smoke 仅机械补脚本顺序。
- `tests/edit-transactions-test.js`：新增纯 Node application 契约测试。
- `tests/beat-ripple-test.js`：直接装载 Store 时补齐显式依赖。
- `run-checks.ps1`、`docs/TESTING.md`：登记测试。
- `docs/ARCHITECTURE.md`、`docs/DECISIONS.md`、`docs/changes/INDEX.md`、`docs/CURRENT_STATE.md` 与本记录：同步真实边界和状态。

## 非目标

- 不改变作品快照的文件/资料库/大纲范围、深拷贝或恢复规范化。
- 不改变最大历史容量、撤销粒度、连续文本输入或编辑器原生 Ctrl+Z。
- 不改变 touch 的时间戳、事件名称/顺序、自动保存或错误提示。
- 不迁移 UI/领域调用者到新 API；`Store.*` 继续作为兼容入口。
- 不改变 schema、导入导出、持久化、真实用户数据、布局、`gap/pos`、删除级联或引擎边界。

## 受影响数据与兼容夹具

- 事务协调器只持有回调和 R004 历史栈引用，不持久化作品数据。
- Store 继续生成并恢复完整作品快照，固定夹具中的稳定 ID、正文、引用、未知字段和手工布局必须保持。

## 事务与撤销边界

- `run(label, action, options)`：capture → history.record → action → commit(options)。
- `runSilent(action, options)`：action → commit(options)，不访问历史。
- undo/redo：仅在目标栈可用时 capture 当前快照 → 栈转移 → restore → replay(direction, label)。
- clear 同时清空 undo/redo；query 只读。

## 横纵要求

协调器无方向语义；时间点、分组、事件块拖动和缩放的横向/纵向真实入口测试必须全部通过。

## 手工意图保护

协调器把快照视为不透明数据；端口、折点、标签偏移、`yOff`、轨道尺寸、正文与引用仍由 Store 原快照逻辑捕获和恢复。

## 验收步骤

1. 纯 Node 测试验证 run/runSilent 顺序、options 透传、undo/redo 对称、空操作零副作用和 clear/query。
2. Store 不再直接 record/undo/redo/clear/query 历史栈；只在装配协调器时传入 R004 History。
3. `persistence-history-test.js` 验证正文、资料库、大纲的提交、undo、redo、保存和重载。
4. 导入失败/成功历史、保存反馈及四组横纵交互事务全部无回归。
5. `audit-project.ps1 -Strict`、Harness 自测、`run-checks.ps1 -RequireUi` 与 `git diff --check` 全部通过。

## 失败与回滚方式

- 恢复 Store 中四类修改、undo/redo、canUndo/canRedo 与切换清空的原直接实现。
- 移除 `edit-transactions.js` 的产品/历史页面装配，删除模块和测试登记。
- 无需迁移或恢复用户数据，因为历史栈只存在于内存且 schema 不变。

## Git 授权

默认只允许只读 Git 检查与本地文件修改；无 commit、push、branch 或其他 Git 写操作授权。

## 实际结果

1. 新增 `EditTransactions` application 协调器，通过注入的 history、capture、restore、commit 和 replay 端口编排完整编辑事务，不识别作品字段或 UI。
2. `mutate`、`mutateSilent`、`mutateLib`、`mutateLibSilent` 已统一委托协调器；资料库事件仍由 Store 在事务提交后按原顺序发出。
3. undo/redo 的可用性检查、当前快照捕获、历史转移、恢复和 replay 已统一委托协调器；空操作继续零捕获、零恢复、零事件和零保存。
4. `canUndo`、`canRedo`、`setWorkspace` 与 `setActiveFile` 的历史查询/清空已迁移；Store 除装配时注入 R004 History 外不再直接操作历史栈。
5. 产品入口和 26 个历史 smoke 页显式装载事务协调器；新增五项纯 Node 契约测试，直接 Store 测试同步装配依赖。
6. 真实 Electron 完整验证为 18 PASS / 0 FAIL / 0 SKIP；活动态严格审计为 23 PASS / 0 WARN / 0 FAIL。
7. Store 公开 API、快照范围、时间戳、事件、自动保存、撤销粒度、schema、用户数据与用户可见行为均未改变。

## 具体改动清单

| 文件/数据 | 修改位置 | 改前 | 改后 | 原因 |
|---|---|---|---|---|
| `js/edit-transactions.js` | 新文件 | 事务流程散落在 Store | 组合 history/capture/restore/commit/replay 的协调器 | 建立 application 边界 |
| `js/store.js` | 四类修改、undo/redo、查询、清空 | 直接编排历史栈和副作用 | 委托协调器，注入作品端口 | 完整迁移真实入口 |
| `index.html`、26 个 `_smoke*.html` | 脚本顺序 | 无事务协调器 | 在 Store 前显式装配 | 保持所有入口可用 |
| `tests/edit-transactions-test.js` | 新文件 | 无独立事务编排测试 | 五项顺序、透传、对称与空操作契约 | 直接验证新边界 |
| `tests/beat-ripple-test.js` | Store 装配 | 未装载事务协调器 | 增加显式依赖 | 对齐生产入口 |
| `run-checks.ps1`、`docs/TESTING.md` | 测试注册 | 16 个 `*-test.js` | 登记第 17 个测试文件 | 统一验证入口 |
| `docs/ARCHITECTURE.md`、`docs/DECISIONS.md` | 当前结构与决定 | Store 直接编排事务 | 记录 application 协调器边界 | 权威文档对齐 |
| `docs/changes/INDEX.md`、`docs/CURRENT_STATE.md`、本记录 | 台账与状态 | R007 活动中 | R007 完成并恢复空闲态 | 可审计交接 |

## 审查提示

- 最需要复核的行为：空 undo/redo 不捕获快照；有历史/静默顺序、lib 事件顺序和工作区/文件切换清空保持不变。
- 未改变但容易被误认为改变的内容：作品快照、touch、业务回调、事件与保存仍由 Store 控制。

## 2026-09-17 契约后续修正

本任务保持旧执行顺序，并未实现异常回滚；R017 后续增加历史检查点与作品原状恢复。正常有历史执行顺序保留；静默执行新增临时失败快照而仍不记历史。不能把本任务的“协调器”理解为当时已保证失败原子性。

## 遗留 OPEN 项

- 作品快照/恢复的数据职责与连续文本撤销粒度保留为后续独立边界。
