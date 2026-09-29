# R004：撤销重做栈内核与 Store 兼容边界

状态：DONE
类型：ARCHITECTURE
所属阶段：架构边界渐进迁移
服务的核心理念：让事务职责脱离全局 Store 后可独立理解、测试、替换和回滚，同时保持一次用户意图一次事务以及旧作品数据不受影响。
最后核对：2026-09-12 / 基线 504796a + R001–R003 working tree

## 用户任务

用户在 R003 完成后再次授权继续推进下一条低风险架构切片。本任务选择撤销/重做栈内核，保留全部 `Store` 兼容入口和既有事务语义。

## 现状与复现

- `js/store.js` 内部直接拥有 `{ undo, redo, max }` 数组及所有容量、入栈、redo 清空、undo/redo 转移和清空逻辑。
- `mutate` 与 `mutateLib` 重复实现相同的历史入栈规则；`setWorkspace` 与 `setActiveFile` 直接清空两个数组。
- `Store` 同时负责作品快照内容、快照恢复、时间戳、保存和事件分发；这些带业务语义的职责不适合在同一步移动。
- 现有真实入口测试已经覆盖正文、资料库、大纲以及时间点、分组、事件块拖动和缩放的单次提交、undo、redo、取消与零历史行为。

## 本次决定

1. 新增纯 `EditHistory` 内核，只拥有历史容量、undo/redo 条目、记录、转移、清空和可用性查询。
2. 历史数据对内核保持不透明；快照创建、深拷贝、规范化与恢复仍由 `Store` 负责。
3. `Store.mutate`、`mutateLib`、`undo`、`redo`、`canUndo`、`canRedo`、`setWorkspace` 与 `setActiveFile` 的公开行为和返回语义保持不变。
4. 保持最大 120 条、记录新操作清空 redo、切换工作区/文件清空历史的现有规则。
5. 为纯内核增加公开契约测试，并继续用真实入口事务测试验证集成行为。

## 修改范围

- `js/edit-history.js`：新增纯历史栈内核。
- `js/store.js`：以 `EditHistory` 替代内部数组操作，保留快照和业务编排。
- `index.html`、`tests/_smoke*.html`：在 `store.js` 前显式装载新依赖；历史 smoke 仅机械补脚本顺序。
- `tests/edit-history-test.js`：新增纯 Node 契约测试。
- `tests/beat-ripple-test.js`：直接装载 Store 时补齐显式依赖。
- `.agents/skills/script-timeline-maintainer/scripts/run-checks.ps1`、`docs/TESTING.md`：登记测试入口。
- `docs/ARCHITECTURE.md`、`docs/DECISIONS.md`、`docs/changes/INDEX.md`、`docs/CURRENT_STATE.md` 与本记录：同步真实边界和状态。

## 非目标

- 不改变历史快照包含的文件、资料库或大纲范围。
- 不改变撤销粒度、连续文本输入、手势预览/提交/取消、自动保存或事件顺序。
- 不改变 `Store` 公开 API，不迁移调用者到新内核。
- 不改变 schema、序列化、规范化、导入导出、持久化或用户数据。
- 不处理 window blur、捕获丢失、`gap/pos`、删除级联或引擎边界。
- 不引入 ES Module、构建工具或第三方状态库。

## 受影响数据与兼容夹具

- 历史栈只存在于当前运行内存，不写入工作区或导出文件。
- 作品快照继续由 Store 深拷贝；稳定 ID、正文、引用、未知字段与手工布局内容不变。
- 使用现有数据往返、持久化历史和四组交互事务固定夹具回归。

## 事务与撤销边界

- 每次 `mutate` / `mutateLib` 仍在执行回调前记录一份快照并清空 redo。
- undo 把当前快照送入 redo 后恢复旧快照；redo 对称执行。
- `mutateSilent` / `mutateLibSilent`、保存和预览仍不创建历史。
- 切换工作区或文件仍清空 undo/redo。

## 横纵要求

历史内核本身无方向语义；既有时间点、分组、事件块拖动和缩放测试必须继续在横向与纵向全部通过。

## 手工意图保护

端口、折点、标签偏移、`yOff`、轨道尺寸和正文仍由原 Store 快照原样捕获/恢复；历史内核不得检查或改写快照内容。

## 验收步骤

1. 纯 Node 测试覆盖记录、redo 清空、undo/redo 对称转移、容量淘汰、清空与不透明数据引用。
2. `persistence-history-test.js` 验证正文、资料库、大纲的提交→undo→redo、显式保存不新增历史及重载清空历史。
3. 四组真实交互事务测试继续验证横纵提交一次、取消零历史和 undo/redo 可逆。
4. 导入失败不覆盖、成功导入清空历史、数据往返与保存反馈测试无回归。
5. `audit-project.ps1 -Strict`、Harness 自测、`run-checks.ps1 -RequireUi` 与 `git diff --check` 全部通过。

## 失败与回滚方式

- 恢复 `store.js` 内部 `{ undo, redo, max }` 及原数组操作。
- 从产品和历史 smoke 脚本顺序中移除 `edit-history.js`，删除该文件与契约测试登记。
- 无需迁移或恢复用户数据，因为历史栈不持久化且作品 schema 不变。

## Git 授权

默认只允许只读 Git 检查与本地文件修改；无 commit、push、branch 或其他 Git 写操作授权。

## 实际结果

1. 新增 `window.EditHistory` 纯内核，提供 `create(max)`、`record`、`undo`、`redo`、`clear`、`canUndo` 与 `canRedo`；条目数据保持不透明。
2. `Store` 改用 `History.create(120)` 管理容量和栈转移；作品快照、深拷贝、恢复规范化、时间戳、事件与自动保存仍留在 Store。
3. `mutate` 和 `mutateLib` 统一经 `history.record` 入栈并清空 redo；undo/redo 仍只在存在目标条目时创建当前快照；切换工作区/文件仍清空全部历史。
4. 产品入口及 26 个历史 smoke 页在 Store 前显式装载历史内核；未修改旧 smoke 断言或生成新的复制式页面测试。
5. 新增五项纯 Node 契约测试，覆盖空栈、对称转移、redo 分支清空、容量淘汰和 clear；真实 Electron 完整验证为 15 PASS / 0 FAIL / 0 SKIP。
6. `Store.*` 公开接口、历史快照范围、撤销粒度、schema、持久化、用户数据和全部用户可见行为均未改变。

## 具体改动清单

| 文件/数据 | 修改位置 | 改前 | 改后 | 原因 |
|---|---|---|---|---|
| `js/edit-history.js` | 新文件 | 历史数组只存在于 Store | 不透明、定长、可独立测试的历史栈内核 | 分离事务基础设施 |
| `js/store.js` | 历史初始化、记录、undo/redo、切换清空 | 直接操作 undo/redo 数组 | 委托 `EditHistory`，保留快照和业务编排 | 兼容迁移 |
| `index.html` | 产品脚本顺序 | `persistence → store` | `persistence → edit-history → store` | 显式装配依赖 |
| `tests/edit-history-test.js` | 新文件 | 无纯历史栈测试 | 五项公开契约断言 | 快速验证事务内核 |
| `tests/beat-ripple-test.js` | Store 测试装载 | 未装载历史内核 | 先装载 Store 的两项显式依赖 | 对齐真实装配 |
| `tests/_smoke*.html` | 26 个历史参考页 | 未装载历史内核 | 机械补齐脚本顺序 | 避免历史参考页失效 |
| `run-checks.ps1`、`docs/TESTING.md` | 测试注册与说明 | 13 个 `*-test.js` | 登记第 14 个测试文件 | 统一验证入口 |
| `docs/ARCHITECTURE.md`、`docs/DECISIONS.md` | 当前结构与决定 | 历史栈属于 Store | 记录已落地内核边界 | 权威文档对齐 |
| `docs/changes/INDEX.md`、`docs/CURRENT_STATE.md`、本记录 | 台账和动态状态 | R004 活动中 | R004 完成并恢复空闲态 | 可审计交接 |

## 审查提示

- 最需要复核的行为：新操作清空 redo；undo/redo 保存当前快照再恢复目标快照；切换文件/工作区清空历史。
- 未改变但容易被误认为改变的内容：快照范围、深拷贝、恢复规范化、自动保存与事件仍属于 Store。

## 遗留 OPEN 项

- 连续文本输入的撤销粒度仍由 `docs/INTERACTION_CONTRACTS.md` 保持 OPEN。
- window blur / 捕获丢失状态清理仍不在本任务内。
