# R010：时间轴只读查询边界

状态：DONE
类型：ARCHITECTURE
所属阶段：架构边界渐进迁移
服务的核心理念：让时间轴领域的集合读取、对象定位和派生视图脱离全局 Store，形成可直接测试、可替换的只读边界，同时保持作品数据与作者手工布局不变。
最后核对：2026-09-15 / 基线 504796a + R001–R009 working tree

## 用户任务

用户明确授权继续一个新的中等切片。本任务迁移时间轴只读查询与派生视图边界，不改变现有产品语义。

## 现状与复现

- Store 仍直接拥有 beats/tracks/blocks/links 集合读取、四类 ID 查询、时间轴范围、事件块/时间点排序、标签统计与过滤、事件块显示颜色等只读逻辑。
- app、timeline、tracks、flow 通过原 `Store.*` 入口高频读取这些结果；Store 内的时间点写算法也依赖 `sortedBeats()`。
- 这些函数不应保存、迁移或规范化作品数据，适合作为独立 timeline domain query 边界；其中 `blockAnchor()` 会修补失效锚点，具有写副作用，不属于本任务。
- 修改前严格审计为 21 PASS / 0 WARN / 0 FAIL；完整检查为 20 PASS / 0 FAIL / 0 SKIP。

## 本次决定

1. 新增 `TimelineQueries`，通过注入当前 state、数值判断和类型查询，拥有时间轴集合读取、ID 查询、范围计算、排序、标签派生与事件块显示颜色。
2. Store 创建一个查询实例，原公开查询入口保持同名、同返回对象/数组语义；UI 与历史真实入口无需改写调用协议。
3. Store 的时间点写算法使用查询边界提供的 `sortedBeats()`，但写算法、事务、事件与保存仍留在原边界。
4. 明确排除具有写副作用的 `blockAnchor()`、全部修改命令以及 `gap/pos` 规则，避免把读查询与修复/编辑语义混在一起。

## 修改范围

- `js/timeline-queries.js`：新增时间轴只读查询与派生视图边界。
- `js/store.js`：装配查询实例，委托原查询入口并让时间点算法使用排序查询。
- `index.html`、`tests/_smoke*.html`：在 Store 前显式装载查询模块；历史 smoke 仅机械补脚本顺序。
- `tests/timeline-queries-test.js`：新增纯 Node 直接契约测试。
- `tests/beat-ripple-test.js`、`run-checks.ps1`、`docs/TESTING.md`：补齐 Store 测试装配和测试注册。
- `docs/ARCHITECTURE.md`、`docs/DECISIONS.md`、`docs/changes/INDEX.md`、`docs/CURRENT_STATE.md` 与本记录：同步真实边界和状态。

## 非目标

- 不改变时间点、事件块、分组、轨道、连线或锚点的任何写算法。
- 不改变 `gap/pos`、范围、排序、标签过滤、颜色回退或空集合的既有语义。
- 不改变 schema、规范化、导入导出、历史、事务、事件、保存或错误提示。
- 不触碰项目/文件删除级联、真实数据迁移、timeline/escape 引擎边界或 UI 组件横向依赖。

## 验收步骤

1. 纯 Node 测试覆盖集合引用、四类 ID 查询、缺失返回、范围/时间比例、排序不改原数组、标签统计/过滤、颜色覆盖/回退和实时 state 切换。
2. Store 不再内联实现本任务中的查询，原 `Store.*` 同名入口及返回语义保持兼容；写算法仍能使用 `sortedBeats()`。
3. 产品入口与全部历史页面在 Store 前装载 `TimelineQueries`，缺失依赖时明确失败。
4. 完整真实入口回归继续覆盖导入往返、保存、撤销/重做、横纵时间点/分组/事件块手势、错误与超时。
5. `audit-project.ps1 -Strict`、Harness 自测、`run-checks.ps1 -RequireUi` 与 `git diff --check` 全部通过。

## 失败与回滚方式

- 恢复 Store 内联查询函数与本地 `sortedBeats()`，移除 `TimelineQueries` 装配。
- 移除产品/历史页面脚本引用、直接测试与检查注册。
- 回滚本记录列出的文档同步；无需迁移或恢复用户数据，因为本边界只读且不持久化。

## Git 授权

默认只允许只读 Git 检查与本地文件修改；无 commit、push、branch 或其他 Git 写操作授权。

## 中等切片检查

- 完整职责或行为边界：timeline 集合读取、对象定位、范围/排序与标签/颜色派生查询。
- 真实生产调用者/入口：Store 原兼容 API 的 app、timeline、tracks、flow 调用，以及 Store 时间点写算法的排序查询。
- 直接契约测试：独立 Node 测试覆盖全部查询类别与只读约束。
- 兼容回归：Store 同名入口与八组 Electron 真实入口测试保持。
- 独立回滚：恢复 Store 内联查询并移除一个新模块、脚本装配和测试登记即可。
- 为什么不应再拆小或与其他任务合并：集合/定位/派生结果共同构成同一只读时间轴视图；再拆会留下多个查询真值，合并锚点修复或编辑命令则会引入写事务与 `gap/pos` 风险。

## 受影响数据与兼容夹具

- 只读取当前活动 timeline 文件及会话中的 `trackTag`；不克隆、不规范化、不写回任何字段。
- 固定夹具中的稳定 ID、正文、引用、未知字段、端口、折点、标签偏移、`yOff` 与轨道尺寸必须逐字/逐值保持。

## 横纵要求

查询不拥有坐标换算；`timelineExtent()` 继续为横向和纵向渲染提供同一范围，完整横纵手势回归必须通过。

## 手工意图保护

本边界只返回现有对象或新排序数组，不写入事件块、时间点、轨道和连线，因此不得改动任何手工布局字段。

## 实际结果

1. 新增 `TimelineQueries`，集中提供四类集合读取、四类 ID 查询、时间轴范围、事件块/时间点排序、标签派生与颜色查询；全部函数只读取当前活动文件或 `trackTag`。
2. Store 在初始化时注入 state、`U.isNum` 与 `typeById`，原 `Store.*` 查询名称和返回对象/数组语义保持；五处时间点写算法继续通过同一 `sortedBeats()` 查询排序。
3. `blockAnchor()` 及全部编辑命令仍留在 Store，没有把锚点修复、事务或 `gap/pos` 写语义混入只读边界。
4. 新增七项纯 Node 契约测试，覆盖集合原引用、ID 缺失、时间比例范围、非破坏排序、标签、颜色及活动文件切换。
5. 产品入口与 26 个历史 smoke 页全部在 Store 前显式装载查询模块；既有 Store Node 装配同步更新。
6. 完整验证为 21 PASS / 0 FAIL / 0 SKIP；稳定 ID、正文、引用、未知字段、手工布局、导入导出、事务和横纵交互均无回归。

## 具体改动清单

| 文件/数据 | 修改位置 | 改前 | 改后 | 原因 |
|---|---|---|---|---|
| `js/timeline-queries.js` | 新文件 | 查询内联在 Store | 独立 timeline 只读 query 边界 | 形成直接可测职责 |
| `js/store.js` | 依赖装配与查询区 | 内联集合/定位/派生查询 | 创建查询实例并保留兼容别名 | 迁移真实生产入口 |
| `index.html`、26 个 `tests/_smoke*.html` | Store 前脚本顺序 | 无查询模块 | 显式装载 `timeline-queries.js` | 保持全部页面入口可运行 |
| `tests/timeline-queries-test.js` | 新文件 | 无直接查询契约 | 七项只读行为测试 | 防止数据和返回语义漂移 |
| `tests/beat-ripple-test.js` | Store 测试装配 | 无查询依赖 | Store 前加载新模块 | 保持写算法兼容回归 |
| `run-checks.ps1`、`docs/TESTING.md` | 测试入口 | 19 个 `*-test.js` | 注册第 20 个测试文件与契约说明 | 统一验证入口 |
| `docs/ARCHITECTURE.md`、`docs/DECISIONS.md` | 当前结构与决定 | Store 拥有 timeline 查询 | 记录读查询边界及保留的写职责 | 权威文档对齐 |
| `docs/changes/INDEX.md`、`docs/CURRENT_STATE.md`、本记录 | 台账与状态 | R010 活动中 | R010 完成并恢复空闲态 | 可审计交接 |

## 审查提示

- 最需要复核的行为：集合是否仍返回活动文件中的原引用、排序是否只复制数组、时间比例范围与标签排序是否完全兼容。
- 未改变但容易被误认为改变的内容：`blockAnchor()` 仍会按原逻辑修补失效锚点；任何编辑命令与 `gap/pos` 语义均未迁移。

## 遗留 OPEN 项

- 具有写副作用的锚点修复和时间轴编辑命令需要另立任务，不由本只读边界授权。
