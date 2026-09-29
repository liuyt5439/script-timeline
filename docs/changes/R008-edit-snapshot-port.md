# R008：作品编辑快照端口与事务接入

状态：DONE
类型：ARCHITECTURE
所属阶段：架构边界渐进迁移
服务的核心理念：把作品快照数据职责从全局 Store 中分离，使事务数据可独立测试和替换，同时保持旧工作区、正文、引用、未知字段与手工布局可逆。
最后核对：2026-09-12 / 基线 504796a + R001–R007 working tree

## 用户任务

用户授权按中等切片规格继续整体重构。本任务承接 R007 的事务 capture/restore 端口，迁移完整的作品编辑快照职责，不改变产品功能或撤销语义。

## 现状与复现

- R007 已让 `EditTransactions` 编排 capture/history/restore/replay，但 Store 内的 `snapshot` 仍直接 JSON 深拷贝当前文件、项目资料库和大纲。
- Store 内的 `applySnapshot` 负责就地覆盖当前文件以保持工作区引用、规范化文件/资料库/大纲，并刷新文件 `meta.updatedAt`。
- 这些职责共同定义“历史里保存什么、怎样安全恢复”，属于单一数据端口；继续留在 Store 会使 application 协调器仍依赖隐式作品实现。
- 现有持久化历史和横纵交互测试已覆盖正文、资料库、大纲、引用与手工布局的 undo/redo 可逆性。

## 本次决定

1. 新增 `EditSnapshots` 数据端口，拥有当前文件 + 项目资料库 + 大纲的 JSON 深拷贝捕获，以及保持文件对象身份的恢复。
2. 文件、资料库和大纲规范化函数与时钟通过工厂端口注入；快照模块不依赖 Store、DOM、Electron、持久化或事件。
3. 保持现有恢复语义：文件使用 `Object.assign` 就地覆盖，资料库/大纲替换为规范化对象，成功恢复后刷新文件 `meta.updatedAt`。
4. 空快照不产生变化；缺少文件/资料库/大纲字段时保持既有条件行为。
5. R007 事务协调器继续只接收 capture/restore 函数；Store 改为通过 `EditSnapshots` 实例提供这两个真实端口。

## 中等切片检查

- 完整职责或行为边界：历史作品快照的捕获、深拷贝、规范化恢复、对象身份与恢复时间戳。
- 真实生产调用者/入口：R007 `EditTransactions` 的 capture/restore 端口，覆盖所有 mutate/undo/redo 调用者。
- 直接契约测试：深拷贝隔离、未知/布局字段、无项目捕获、就地文件恢复、规范化、部分/空快照和时钟。
- 兼容回归：正文/资料库/大纲历史、导入历史清空、保存重载，以及时间点/分组/事件块横纵事务。
- 独立回滚：恢复 Store 内原 `snapshot` / `applySnapshot`，移除模块装配与测试。
- 为什么不应再拆小或与其他任务合并：捕获与恢复共同定义一个快照契约，拆开会形成双重格式真值；领域 normalize 或持久化属于不同风险边界，不并入。

## 修改范围

- `js/edit-snapshots.js`：新增作品编辑快照端口。
- `js/store.js`：装配快照端口并替换内部 capture/restore 实现。
- `index.html`、`tests/_smoke*.html`：在事务协调器与 Store 前显式装载快照端口；历史 smoke 仅机械补顺序。
- `tests/edit-snapshots-test.js`：新增纯 Node 数据契约测试。
- `tests/beat-ripple-test.js`：直接装载 Store 时补齐显式依赖。
- `run-checks.ps1`、`docs/TESTING.md`：登记测试。
- `docs/ARCHITECTURE.md`、`docs/DECISIONS.md`、`docs/changes/INDEX.md`、`docs/CURRENT_STATE.md` 与本记录：同步真实边界和状态。

## 非目标

- 不改变快照范围、JSON 深拷贝语义或现有根字段恢复行为。
- 不改变 normalize/normalizeLibrary/normalizeOutline 的业务规则。
- 不改变最大历史容量、撤销粒度、事务顺序、事件、保存或错误提示。
- 不迁移 UI/领域调用者，不改变 Store 公开 API。
- 不改变 schema、导入导出、持久化、真实用户数据、布局算法、`gap/pos`、删除级联或引擎边界。

## 受影响数据与兼容夹具

- 快照仍只存在于运行内存，不进入持久化工作区或导出。
- 捕获内容继续包含当前文件全部可序列化字段、项目资料库和大纲；未知字段、稳定 ID、正文、引用、端口、折点、`yOff` 与轨道尺寸不得丢失。

## 允许的规范化变化或迁移

无。恢复继续调用原 Store normalizer，且不产生持久化 schema 迁移。

## 事务与撤销边界

- R007 仍拥有事务顺序；R008 只实现 capture/restore 数据端口。
- capture 在业务动作前执行；undo/redo 在历史转移后恢复快照，再由事务协调器 replay。

## 手工意图保护

直接契约和真实入口回归共同验证布局与扩展字段经捕获/恢复保持；快照端口不得筛选字段或运行自动布局。

## 验收步骤

1. 纯 Node 测试验证快照深拷贝、未知/布局字段保真、对象身份、normalizer 调用、时钟和空/部分数据行为。
2. Store 的事务 capture/restore 只委托 `EditSnapshots`，不再内联 JSON 深拷贝或恢复规则。
3. `persistence-history-test.js` 验证正文、资料库、大纲提交/undo/redo、保存与重载。
4. 导入历史与四组横纵交互事务测试无回归；无 console/page error、超时或非零退出码。
5. `audit-project.ps1 -Strict`、Harness 自测、`run-checks.ps1 -RequireUi` 与 `git diff --check` 全部通过。

## 失败与回滚方式

- 恢复 Store 内原 `snapshot` / `applySnapshot` 函数体。
- 移除 `edit-snapshots.js` 的产品/历史页面装配，删除模块和测试登记。
- 无需迁移或恢复用户数据，因为快照不持久化且 schema 不变。

## Git 授权

默认只允许只读 Git 检查与本地文件修改；无 commit、push、branch 或其他 Git 写操作授权。

## 实际结果

1. 新增 `EditSnapshots` 数据端口，完整拥有当前文件、项目资料库和大纲的 JSON 深拷贝捕获，以及规范化恢复、文件对象身份保持和恢复时间戳。
2. normalizeFile、normalizeLibrary、normalizeOutline 与时钟均由 Store 注入；模块不依赖 Store、DOM、Electron、持久化、事件或任何具体作品字段。
3. Store 原 `snapshot` / `applySnapshot` 内联实现已替换为 `editSnapshots.capture` / `restore`，并继续作为 R007 事务协调器的真实 capture/restore 端口。
4. 产品入口和 26 个历史 smoke 页显式装载快照模块；新增五项纯 Node 契约测试，覆盖深拷贝、未知/布局字段、无项目、对象身份、normalizer、时钟及空/部分恢复。
5. 真实 Electron 完整验证为 19 PASS / 0 FAIL / 0 SKIP；活动态严格审计为 23 PASS / 0 WARN / 0 FAIL。
6. 快照范围、normalizer 规则、历史容量、撤销粒度、事件、保存、schema、用户数据和用户可见行为均未改变。

## 具体改动清单

| 文件/数据 | 修改位置 | 改前 | 改后 | 原因 |
|---|---|---|---|---|
| `js/edit-snapshots.js` | 新文件 | 快照数据职责内联在 Store | 捕获/恢复工厂与注入端口 | 独立数据边界 |
| `js/store.js` | snapshot/applySnapshot | 内联 JSON 深拷贝与恢复 | 委托 EditSnapshots | 接入真实事务端口 |
| `index.html`、26 个 `_smoke*.html` | 脚本顺序 | 无快照模块 | 在 transaction/Store 前显式装配 | 保持所有入口可用 |
| `tests/edit-snapshots-test.js` | 新文件 | 无独立快照契约 | 五项数据/身份/恢复测试 | 直接验证新边界 |
| `tests/beat-ripple-test.js` | Store 装配 | 未装载快照模块 | 增加显式依赖 | 对齐生产入口 |
| `run-checks.ps1`、`docs/TESTING.md` | 测试注册 | 17 个 `*-test.js` | 登记第 18 个测试文件 | 统一验证入口 |
| `docs/ARCHITECTURE.md`、`docs/DECISIONS.md` | 当前结构与决定 | Store 拥有快照数据实现 | 记录独立快照端口 | 权威文档对齐 |
| `docs/changes/INDEX.md`、`docs/CURRENT_STATE.md`、本记录 | 台账与状态 | R008 活动中 | R008 完成并恢复空闲态 | 可审计交接 |

## 审查提示

- 最需要复核的行为：文件对象身份保持，资料库/大纲规范化恢复，未知字段与手工布局可逆，空快照无副作用。
- 未改变但容易被误认为改变的内容：normalizer 规则、事务顺序、历史容量、保存和事件仍保持原样。

## 2026-09-17 契约后续修正

本任务有意保持原 Object.assign 根字段行为；阶段审计证明它不能撤销新增根字段。R017 改为副本规范化后就地精确恢复字段集合，保留文件身份和捕获时未知字段，并新增不规范化/不刷新时间戳的失败恢复端口。这里的原施工合同与原验证数字仍是历史事实。

## 遗留 OPEN 项

- normalize/migrate 的数据边界和连续文本撤销粒度仍是后续独立任务。
