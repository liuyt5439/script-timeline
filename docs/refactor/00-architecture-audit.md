# 步骤 1：当前代码架构只读诊断

状态：诊断完成（未修改任何代码）
诊断时间：2026-09-09 / `62b9068` + working tree
范围：`js/`、`index.html`、`main.js`、`css/`、`tests/`

## 结论

当前架构不是“有点乱”，而是**没有分层**：`store.js` 是一个承担 10 类职责的上帝对象，10 个 UI 模块以星形方式直接依赖它（合计 614 处调用），UI 模块之间又互相横向调用，全部靠 `window.*` 全局变量与 `index.html` 的 script 顺序隐式连线。**没有边界，所以改不动**——这是“底层太烂”的准确含义。

## 方法与口径

- 全部为只读统计：`Get-Content -Raw` + 正则计数，未加载、未执行产品代码。
- `Store.` 计数含属性访问与方法调用，是**耦合强度的下界**，不含解构后的别名调用。
- 行数用 `Get-Content` 行数；`store.js` 的导出符号数由最后一个 `return { ... }` 块内的标识符去重统计。
- 复现：`docs/refactor/` 各文件引用的数字均可用等价命令重跑（方案落地后由 `scripts/architecture-report.ps1` 固化）。

## 1. 规模基线（2026-09-09 实测）

| 项目 | 数值 |
|---|---|
| `js/` 文件数 / 总行数 | 12 / 8,837 |
| 最大单文件 | `store.js` 1,955 行 |
| `store.js` 导出符号 | 127 |
| `index.html` | 411 行 / 223 个 `id` / 9 个面板视图 |
| `css/` | 8 个文件 / 73.6 KB |
| 测试 | 11 个 `*-test.js`（全部走 Electron 真实页面）+ 26 个遗留 `_smoke*.html` |
| 改动账本 | 15 份 `docs/changes/NNN-*.md` |
| 桌面外壳 | `main.js` 49 行（Electron 31） |

## 2. 依赖矩阵（谁调用 `Store.`）

| 模块 | 行数 | `Store.` 调用 | `$(` DOM 查询 | `innerHTML` | `addEventListener` | 函数数 |
|---|---|---|---|---|---|---|
| store.js | 1,955 | **0** | 0 | 0 | 0 | 109 |
| tracks.js | 1,009 | **116** | 14 | 8 | 28 | 25 |
| escape.js | 1,022 | 25 | **80** | 37 | 35 | 44 |
| library.js | 957 | 92 | 29 | 41 | 45 | 33 |
| app.js | 893 | 100 | **110** | 19 | 40 | 32 |
| timeline.js | 758 | 103 | 48 | 5 | 42 | 29 |
| outline.js | 700 | 65 | 32 | 15 | 49 | 21 |
| flow.js | 646 | 48 | 11 | 2 | 12 | 30 |
| projects.js | 290 | 37 | 10 | 10 | 18 | 10 |
| editor.js | 241 | 0 | 2 | 2 | 10 | 5 |
| notes.js | 216 | 27 | 7 | 3 | 17 | 9 |
| util.js | 150 | 1 | 4 | 2 | 2 | 0 |
| **合计** | **8,837** | **614** | **347** | **144** | **298** | — |

## 3. 五类结构问题

### 3.1 上帝对象：`store.js`

1,955 行、109 个函数、**127 个导出符号**，同时承担：

| 职责类别 | 导出符号（摘） |
|---|---|
| 状态与选择 | `state`、`select`、`selectedBlock(s)`、`isBeatSelected`、`selectedBeatIds` |
| 事务与历史 | `mutate`、`mutateSilent`、`touch`、`undo`、`redo`、`canUndo`、`canRedo` |
| 持久化与导入导出 | `save`、`exportJSON`、`importJSON`、`exportWorkspaceJSON`、`importWorkspaceJSON`、`exportProjectJSON`、`exportChangePackageJSON`、`applyChangePackage(FromText)` |
| 工作区/项目/文件夹/文件 | `createProject`、`renameProject`、`deleteProject`、`createFolder`、`renameFolder`、`deleteFolder`、`createFile`、`createEscapeFile`、`renameFile`、`deleteFile`、`setFileTags`、`allFileTags` |
| 时间轴模型 | `beats`、`tracks`、`blocks`、`links`、`trackOf`、`blockById`、`beatById`、`linkById`、`timelineExtent`、`sortedBlocks` |
| beat/block 事务 | `moveBeat`、`rippleBeatBy`、`setBlockSpan`、`setBlockSpanRipple`、`moveBlockToPlayhead`、`evenAllBeats`、`evenBeatRange`、`scaleBeatRange`、`setBeatGap`、`resyncBlocks` |
| 分组与比例 | `createBeatGroup`、`moveBeatGroup`、`scaleBeatGroup`、`setTrackTimeScale`、`setBeatDate`、`setTimelineDateMode` |
| 资料库 CRUD | `createLibCategory`、`deleteLibEntry`、`setLibEntryTemplate`、`moveLibEntry`、`mutateLib` |
| 大纲 CRUD | `createOutlineNode`、`moveOutlineNode`、`setOutlineColor`、`outlineEffectiveColor` |
| 其它 | `normalizeEscape`、`searchProject`、`resetSessionBaseline`、`on`/`emit`（事件总线）、`TYPES`/`NOTE_COLORS`（常量表） |

后果：任何改动都要先理解近 2,000 行的全局状态机；职责之间无隔离，事务边界、持久化边界、UI 边界混在同一命名空间。

### 3.2 星形依赖，而非分层

10 个模块共 614 处 `Store.` 调用，而 `store.js` 对其它模块引用为 **0**。这看起来像“单向依赖”，实际是**中心化**：没有领域层承接职责，`Store` 同时是数据仓库、领域模型、事务管理器、持久化层和事件总线。依赖方向不是 `ui → domain → core`，而是 `everyone → 一切`。

### 3.3 横向耦合（UI 之间直接互调）

| 被调模块 | 调用方与次数 |
|---|---|
| `Tracks` | `Timeline` 24、`App` 5、`Flow` 8、`Library` 3 |
| `Timeline` | `Tracks` 1、`App` 15、`Flow` 1、`Projects` 1 |
| `Library` | `Editor` 2、`App` 3 |
| `Outline` | `App` 2 |

`timeline.js ↔ tracks.js` 双向依赖；`app.js` 同时依赖 6 个模块。UI 层没有契约，改动会在模块间连锁。

### 3.4 没有模块系统

12 个文件都是 `window.X = (function(){...})()` 形式的 IIFE，依赖关系由 `index.html` 第 401–411 行的 `<script>` 顺序隐式决定（`util → store → editor → library → timeline → tracks → flow → notes → outline → escape → projects → app`）。后果：

- 依赖关系无法静态分析，只能靠约定；
- 无法按需加载、无法做真正的单元测试；
- 加载顺序错误会以运行时错误形式出现，而不是构建期错误。

### 3.5 测试被迫黑盒

因为模块不导出，11 个测试全部通过 Electron 加载真实 `index.html` 驱动（集成测试）。后果：

- 单个纯函数（如 `rippleBeatBy`、`evenBeatRange`）无法直接断言，只能通过 UI 手势间接验证；
- 测试运行成本高（每个测试要起一次 Electron），受限环境下直接不可执行（2026-09-09 实测 7 个 UI 测试在沙箱内 `SKIP`）；
- 26 个遗留 `_smoke*.html` 页面副本正是这一约束的历史产物。

## 4. 耦合热点清单（重构时的硬骨头）

| 热点 | 证据 | 风险 |
|---|---|---|
| `Store` ↔ 所有 UI | 614 处调用 | 拆分时每处调用点都要归类到新层 |
| `Store` 内部事务边界 | `mutate`/`mutateSilent` 包裹全部写操作 | 拆分必须保持“一次手势一条历史”不变量 |
| `timeline.js ↔ tracks.js` | 双向依赖 | 需要显式接口契约才能解开 |
| `app.js` 编排 6 个模块 | 100 处 `Store.` + 110 处 DOM 查询 | 顶栏/状态栏/快捷键与业务逻辑混杂 |
| `escape.js` 独立引擎 | 1,022 行、80 处 DOM 查询、与 `Store` 仅 25 处耦合 | 是相对可隔离的模块，可作为分层试点 |
| 数据模型与视图耦合 | `dateMode`/`date`/`timeScale` 等字段直接影响渲染 | 语义重构与结构重构会互相干扰 |

## 5. 数据模型现状（结构重构的约束）

- 单一活动对象 `state.project`，通过 `engineOf` 分派 `timeline | escape` 两种引擎；
- 四类导入导出（工作区 / 项目 / 单文件 / 修改包）+ normalize/migrate 全部位于 `store.js`；
- 未知字段保留、稳定 ID、手工布局保护等规则由 `docs/DATA_CONTRACT.md` 约束，重构不得破坏；
- `gap`/`pos` 的持久化语义仍是 OPEN（见 `docs/changes/013-*.md`），**结构重构应避免同时改语义**。

## 6. 可重构性评估

| 维度 | 现状 | 重构难度 |
|---|---|---|
| 模块边界 | 无 | 高（需要先定义层与接口） |
| 依赖方向 | 星形 + 横向 | 高（614 处调用需迁移） |
| 状态管理 | 全局单例 + 直接改字段 | 高（事务边界必须保持） |
| 持久化 | 与状态管理同层 | 中（接口相对清晰） |
| 双引擎 | `escape.js` 较独立 | 低（可作试点） |
| 测试 | 全集成、黑盒 | 高（需要模块化后才能补单测） |
| 数据兼容 | 规则明确、有夹具 | 中（迁移期必须双跑） |

## 7. 未决问题（待用户或代码进一步确认）

1. 目标分层粒度：`core / domain / repo / ui` 四层，还是更粗/更细？
2. 是否引入 ES Module 或构建工具；`window.*` 是否保留兼容层。
3. `store.js` 拆分顺序：先抽持久化，还是先抽领域模型。
4. 数据格式是否随结构重构一起改（建议：**不一起改**，先保持 schema 稳定）。
5. 双引擎适配器是否需要显式接口（当前靠 `engineOf` 分支）。
