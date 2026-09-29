# R009：编辑会话与选择状态边界

状态：DONE
类型：ARCHITECTURE
所属阶段：架构边界渐进迁移
服务的核心理念：把临时 UI 会话状态与持久作品事实分离，使选择、模式和会话重置可独立测试与替换，同时不改写作者作品数据。
最后核对：2026-09-13 / 基线 504796a + R001–R008 working tree

## 用户任务

用户授权按中等切片规格继续整体重构。本任务迁移编辑会话、选择、多选与视图模式状态边界，不改变现有交互语义。

## 现状与复现

- Store 的 `state` 同时包含持久工作区/当前文件引用，以及 selection、blockSet、beatSet、playhead、focusTrack、linkFrom、trackTag、layout、beatMode 等临时 UI 会话状态。
- Store 内部直接实现事件块/时间点多选、主选择回退、选择查询、标签追踪、横纵方向、beat 模式和多选开关。
- timeline、flow 和 tracks 还直接写入 playhead、linkFrom 与 focusTrack；工作区加载和文件切换直接清理不同子集的会话状态。
- 这些状态不进入工作区 schema 或历史快照，适合作为独立 UI/application session 边界。

## 本次决定

1. 新增 `EditorSession`，拥有临时会话默认值、选择/多选操作、选择查询、标签/布局/beat/多选模式，以及 playhead/linkFrom/focusTrack 写入口。
2. Store 的 `state` 继续作为兼容对象公开，但临时字段默认值由 `EditorSession.createState()` 提供；业务模块不得再直接写 playhead、linkFrom 或 focusTrack。
3. 保持现有选择细节：block 与 beat 各自集合不因切换到另一类型自动互清；选中轨道/连线/便签或取消时清空两个集合；additive 取消主选择时回退到集合最后一项。
4. 保持现有模式细节：非法 layout 回落 h；非法 beatMode 回落 ripple；linkedMode 与 beatMode 的现有同步规则不变；关闭多选仅保留当前主事件块。
5. 保持加载/切换清理差异：启动加载只重置 trackTag、focusTrack、layout；文件切换只重置 trackTag、focusTrack、playhead、selection，不额外清除多选集合或其他模式。

## 中等切片检查

- 完整职责或行为边界：临时编辑会话默认值、选择/多选、视图模式、临时定位状态与生命周期重置。
- 真实生产调用者/入口：Store 的全部选择/模式 API，timeline playhead，flow linkFrom，tracks focusTrack，以及 load/setActiveFile 重置。
- 直接契约测试：默认值、block/beat additive 与回退、查询、非内容选择清理、模式规范化、多选关闭和两类重置范围。
- 兼容回归：应用选择、标签追踪、横纵模式、时间点/分组/事件块事务和现有真实入口全套测试。
- 独立回滚：恢复 Store 内选择/模式实现及三个模块直接状态写入，移除 Session 装配与测试。
- 为什么不应再拆小或与其他任务合并：这些字段共享“临时、非持久、非历史”的所有权和生命周期；拆开会保留多个会话真值，领域数据或布局算法则属于不同边界。

## 修改范围

- `js/editor-session.js`：新增编辑会话与选择状态边界。
- `js/store.js`：使用 Session 默认值，委托选择/模式/临时状态/重置，并继续导出兼容 API。
- `js/timeline.js`、`js/flow.js`、`js/tracks.js`：把 playhead、linkFrom、focusTrack 直接写入迁移到 Store 兼容命令。
- `index.html`、`tests/_smoke*.html`：在 Store 前显式装载 Session；历史 smoke 仅机械补顺序。
- `tests/editor-session-test.js`：新增纯 Node 契约测试。
- `tests/beat-ripple-test.js`、`run-checks.ps1`、`docs/TESTING.md`：补齐装配和测试注册。
- `docs/ARCHITECTURE.md`、`docs/DECISIONS.md`、`docs/changes/INDEX.md`、`docs/CURRENT_STATE.md` 与本记录：同步真实边界和状态。

## 非目标

- 不改变任何选择、多选、焦点、播放头、连线模式、标签追踪或横纵/beat 模式交互。
- 不改变工作区/文件切换时既有清理范围，即使发现潜在残留也不顺手修正。
- 不把临时会话状态持久化，不改变 schema、历史快照、导入导出或用户数据。
- 不改变 timeline、flow、tracks 的渲染、几何、连线或布局算法。
- 不触碰 `gap/pos`、删除级联、真实数据迁移或引擎边界。

## 受影响数据与兼容夹具

- 仅运行期临时状态受影响；工作区 JSON、快照和导出文件形状不变。
- 固定夹具中的稳定 ID、正文、引用、未知字段和手工布局不得变化。

## 事务与撤销边界

Session 操作不进入历史；R007/R008 的事务、快照、保存和 replay 行为保持不变。

## 横纵要求

layout 状态规范化与现有横向/纵向交互测试必须全部通过；Session 不拥有几何计算。

## 手工意图保护

Session 不读取或写入作品布局字段；focusTrack、playhead 等仅为运行期定位状态，不进入作品数据。

## 验收步骤

1. 纯 Node 测试覆盖默认状态、block/beat 选择集合、主选择回退、查询与缺失项过滤、模式及生命周期重置。
2. timeline、flow、tracks 不再直接赋值 playhead、linkFrom、focusTrack；全部经 Store Session 命令。
3. Store 原选择/模式 API 与 `Store.state` 读取兼容保持。
4. 全部真实入口测试通过，尤其横纵事务、选择后的 undo/redo、console/page error 和超时检查。
5. `audit-project.ps1 -Strict`、Harness 自测、`run-checks.ps1 -RequireUi` 与 `git diff --check` 全部通过。

## 失败与回滚方式

- 恢复 Store 中临时状态默认值、选择/模式函数和两类生命周期重置。
- 恢复 timeline/flow/tracks 对 Store.state 的原直接赋值。
- 移除 `editor-session.js` 的产品/历史页面装配，删除模块和测试登记。
- 无需迁移或恢复用户数据，因为 Session 不持久化。

## Git 授权

默认只允许只读 Git 检查与本地文件修改；无 commit、push、branch 或其他 Git 写操作授权。

## 实际结果

1. 新增 `EditorSession`，集中提供临时会话默认值、block/beat 选择与多选、选择查询、标签/布局/beat/多选模式、playhead/linkFrom/focusTrack 写入口和生命周期重置。
2. Store 的公开 `state` 继续保留 workspace/project 与全部原临时字段，但临时默认值由 Session 创建；原选择/模式函数改为兼容委托。
3. timeline 的 playhead、flow 的 linkFrom 和 tracks 的 focusTrack 已从直接赋值迁移到 Store Session 命令；产品模块不再直接写这三类临时字段。
4. 启动加载与文件切换分别委托 `resetForLoad` / `resetForFileSwitch`，严格保留原不同清理范围；未擅自清除文件切换后的 blockSet/beatSet 或 linkFrom。
5. 新增七项纯 Node 契约测试，覆盖默认值、集合独立、additive 回退、跨类型保留、查询过滤、模式联动、关闭多选和生命周期范围。
6. 产品入口及 26 个历史 smoke 页显式装载 Session；真实 Electron 完整验证为 20 PASS / 0 FAIL / 0 SKIP，活动态严格审计为 23 PASS / 0 WARN / 0 FAIL。
7. 工作区 schema、作品数据、快照、历史、持久化、几何算法及用户可见行为均未改变。

## 具体改动清单

| 文件/数据 | 修改位置 | 改前 | 改后 | 原因 |
|---|---|---|---|---|
| `js/editor-session.js` | 新文件 | 临时状态与行为散落在 Store/模块 | 会话默认值、选择、模式、写入口与重置 | 分离 UI 会话所有权 |
| `js/store.js` | state 默认值、选择/模式函数、加载/切换重置 | 内联实现 | Session 创建与兼容委托 | 迁移完整真实入口 |
| `js/timeline.js` | playhead 设置 | 直接写 Store.state | `Store.setPlayhead` | 收口临时状态写入 |
| `js/flow.js` | linkFrom 设置/取消 | 直接写 Store.state | `Store.setLinkFrom` | 收口连线会话写入 |
| `js/tracks.js` | focusTrack 清除/切换 | 直接写 Store.state | `Store.setFocusTrack` / `toggleFocusTrack` | 收口轨道焦点写入 |
| `index.html`、26 个 `_smoke*.html` | 脚本顺序 | 无 Session 模块 | 在 Store 前显式装配 | 保持全部入口可用 |
| `tests/editor-session-test.js` | 新文件 | 无会话直接契约 | 七项默认、选择、模式与重置测试 | 直接验证边界 |
| `tests/beat-ripple-test.js` | Store 装配 | 未装载 Session | 增加显式依赖 | 对齐生产入口 |
| `run-checks.ps1`、`docs/TESTING.md` | 测试注册 | 18 个 `*-test.js` | 登记第 19 个测试文件 | 统一验证入口 |
| `docs/ARCHITECTURE.md`、`docs/DECISIONS.md` | 当前结构与决定 | 临时会话属于 Store | 记录 Session 边界 | 权威文档对齐 |
| `docs/changes/INDEX.md`、`docs/CURRENT_STATE.md`、本记录 | 台账与状态 | R009 活动中 | R009 完成并恢复空闲态 | 可审计交接 |

## 审查提示

- 最需要复核的行为：跨 block/beat 类型集合保留、additive 回退、关闭多选保留主块、加载/切换重置范围和三类直接写迁移。
- 未改变但容易被误认为改变的内容：Store.state 仍公开可读，作品数据与几何逻辑完全不属于 Session。

## 遗留 OPEN 项

- 是否在文件切换时清空 blockSet/beatSet 属于产品语义，保持现状并等待专项裁决。
