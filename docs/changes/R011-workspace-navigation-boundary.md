# R011：工作区激活与文件切换边界

状态：DONE
类型：ARCHITECTURE
所属阶段：架构边界渐进迁移
服务的核心理念：把工作区装载和文件切换的一次性生命周期编排从全局 Store 分离，使活动项目/文件定位、历史清理、临时会话重置和基线切换可直接测试，同时保护作品数据与不同引擎语义。
最后核对：2026-09-15 / 基线 504796a + R001–R010 working tree

## 用户任务

用户明确授权继续下一个中等切片。本任务迁移工作区激活、活动对象查询和文件切换生命周期，不改变现有产品语义。

## 现状与复现

- Store 直接实现 `workspace()`、`activeProject()`、`activeFile()`、`engineOf()`，并在 `setWorkspace()` / `setActiveFile()` 中编排活动 ID、当前文件引用、历史清理、编辑会话重置、修改包基线和 workspace 事件。
- app、projects、library、outline、timeline 与 escape 等真实模块依赖这些兼容入口；工作区导入、项目导入、新建项目/文件和修改包应用也复用同一激活路径。
- `setWorkspace()` 还调用 Store 的 schema 规范化和文件规范化；这些数据规则不属于导航边界，必须作为注入端口保留在 Store。
- 修改前严格审计为 21 PASS / 0 WARN / 0 FAIL；完整检查为 21 PASS / 0 FAIL / 0 SKIP。

## 本次决定

1. 新增 `WorkspaceNavigation`，拥有工作区/活动项目/活动文件读取、引擎判别，以及装载工作区和切换文件的生命周期顺序。
2. Store 注入工作区规范化、当前文件设置、事务清空、编辑会话重置、修改包基线重建/查询和事件分发；模块不理解 schema、历史条目、作品结构或事件总线实现。
3. 保持装载工作区的顺序：规范化并设置 workspace → 修正活动 ID → 清空事务 → 设置/规范化当前文件 → 重建修改包基线 → 发 workspace 事件。
4. 保持切换文件的顺序：解析项目/文件回退 → 更新活动 ID → 清空事务 → 重置文件切换会话 → 设置/规范化当前文件 → 仅跨项目时重建修改包基线 → 发 workspace 事件。

## 修改范围

- `js/workspace-navigation.js`：新增工作区激活、活动对象查询与文件切换协调边界。
- `js/store.js`：装配导航实例，委托旧公开入口并保留规范化/会话基线端口。
- `index.html`、`tests/_smoke*.html`：在 Store 前显式装载导航模块；历史 smoke 仅机械补脚本顺序。
- `tests/workspace-navigation-test.js`：新增纯 Node 生命周期契约测试。
- `tests/beat-ripple-test.js`、`run-checks.ps1`、`docs/TESTING.md`：补齐 Store 测试装配和测试注册。
- `docs/ARCHITECTURE.md`、`docs/DECISIONS.md`、`docs/changes/INDEX.md`、`docs/CURRENT_STATE.md` 与本记录：同步真实边界和状态。

## 非目标

- 不改变工作区/文件 schema、normalize 规则、导入导出、保存或错误提示。
- 不迁移项目、文件夹、文件的创建、重命名、标签或删除；不触碰删除级联和恢复语义。
- 不改变 timeline/escape 判别规则、作品内容、稳定 ID、引用、未知字段或手工布局。
- 不改变历史容量/条目、编辑会话字段、修改包差异格式或业务事件名称。
- 不改变 UI 渲染、项目树交互或技术栈。

## 验收步骤

1. 纯 Node 测试覆盖空/有效/失效活动项目回退、活动文件原引用、引擎回退、工作区装载顺序、显式/回退文件切换、同项目/跨项目基线差异和事件参数。
2. Store 不再内联实现活动对象查询与两类激活流程；原 `Store.workspace/activeProject/activeFile/engineOf/setWorkspace/setActiveFile` 契约保持。
3. 产品入口与全部历史页面在 Store 前装载 `WorkspaceNavigation`，缺失依赖时明确失败。
4. 完整真实入口回归继续覆盖工作区/项目/单文件/修改包导入、活动文件切换、持久化、撤销/重做、横纵手势、双引擎、错误与超时。
5. `audit-project.ps1 -Strict`、Harness 自测、`run-checks.ps1 -RequireUi` 与 `git diff --check` 全部通过。

## 失败与回滚方式

- 恢复 Store 内联的工作区/活动对象/引擎查询与 `setWorkspace()` / `setActiveFile()` 流程。
- 恢复会话基线对象原位置，移除导航模块装配、页面脚本、直接测试和检查注册。
- 回滚本记录列出的文档同步；没有 schema 或作品内容迁移，无需恢复用户数据。

## Git 授权

默认只允许只读 Git 检查与本地文件修改；无 commit、push、branch 或其他 Git 写操作授权。

## 中等切片检查

- 完整职责或行为边界：工作区装载、活动对象查询、文件切换及其生命周期副作用顺序。
- 真实生产调用者/入口：工作区/项目导入、新建项目/文件、项目树与资料搜索跳转，以及 app/outline/timeline/escape 的活动对象读取。
- 直接契约测试：独立 Node 测试覆盖查询、回退、调用顺序、同/跨项目基线与事件。
- 兼容回归：Store 六个同名入口与全部 Electron 真实入口测试保持。
- 独立回滚：恢复 Store 两段内联流程和四个查询，移除单一模块及装配/测试登记即可。
- 为什么不应再拆小或与其他任务合并：查询和切换共享同一活动 ID/当前文件真值与生命周期；分拆会留下双重激活逻辑，合并 CRUD/删除或持久化则会引入不同数据风险和回滚边界。

## 受影响数据与兼容夹具

- 仅更新工作区 `activeProjectId`、`activeFileId` 与运行期 `state.project` 引用；沿用 Store 现有 normalizer，不增加、删除或迁移字段。
- 固定夹具中的稳定 ID、正文、引用、未知字段、端口、折点、标签偏移、`yOff`、轨道尺寸及 engine 值必须保持。

## 事务与撤销边界

- 工作区装载和文件切换继续清空撤销/重做；不创建历史条目。
- 文件切换继续重置既有临时会话字段；只有跨项目才重建修改包会话基线。

## 删除、引用与恢复边界

本任务不执行、迁移或改变任何删除操作；不清理引用。回滚只恢复代码路径，不涉及数据恢复。

## 实际结果

1. 新增 `WorkspaceNavigation`，集中提供工作区/活动项目/活动文件查询、显式 escape 判别、工作区装载和文件切换协调。
2. Store 注入 normalize、事务清空、EditorSession 文件切换重置、setProject、修改包会话基线与事件端口；原六个公开入口保持同名兼容。
3. 工作区装载继续总是重建修改包基线且不重置 EditorSession；文件切换继续先清历史、再重置会话和设置文件，并只在跨项目时重建基线。
4. 新增六项纯 Node 契约测试，覆盖活动对象原引用、失效 ID 回退、引擎判别、两类生命周期顺序、事件参数和同/跨项目差异。
5. 产品入口与 26 个历史 smoke 页全部在 Store 前显式装载导航模块；Store Node 装配同步更新。
6. 完整验证为 22 PASS / 0 FAIL / 0 SKIP；工作区/项目/单文件/修改包导入、双引擎、持久化、撤销/重做、稳定 ID、正文、引用、未知字段和手工布局均无回归。

## 具体改动清单

| 文件/数据 | 修改位置 | 改前 | 改后 | 原因 |
|---|---|---|---|---|
| `js/workspace-navigation.js` | 新文件 | 导航与激活流程内联在 Store | 独立活动工作区生命周期协调边界 | 形成直接可测职责 |
| `js/store.js` | session 位置、工作区激活区与导出 | 内联六个查询/命令 | 创建导航实例并保留兼容别名 | 迁移真实生产入口 |
| `index.html`、26 个 `tests/_smoke*.html` | Store 前脚本顺序 | 无导航模块 | 显式装载 `workspace-navigation.js` | 保持全部页面入口可运行 |
| `tests/workspace-navigation-test.js` | 新文件 | 无直接生命周期契约 | 六项查询、回退、顺序与基线测试 | 防止激活语义漂移 |
| `tests/beat-ripple-test.js` | Store 测试装配 | 无导航依赖 | Store 前加载新模块 | 保持 Store 写算法兼容回归 |
| `run-checks.ps1`、`docs/TESTING.md` | 测试入口 | 20 个 `*-test.js` | 注册第 21 个测试文件与契约说明 | 统一验证入口 |
| `docs/ARCHITECTURE.md`、`docs/DECISIONS.md` | 当前结构与决定 | 激活生命周期属于 Store | 记录导航边界与保留端口 | 权威文档对齐 |
| `docs/changes/INDEX.md`、`docs/CURRENT_STATE.md`、本记录 | 台账与状态 | R011 活动中 | R011 完成并恢复空闲态 | 可审计交接 |

## 审查提示

- 最需要复核的行为：两类激活调用顺序、无效 ID 回退、文件对象身份、同项目不重建修改包基线、跨项目重建基线。
- 未改变但容易被误认为改变的内容：Store 的 normalize/setProject/resetSessionBaseline 仍拥有原数据和会话语义；点击切换文件仍不额外触发保存。

## 2026-09-17 生命周期后续修正

R016 后续将工作区装载分为 prepare/commit，在写盘前准备活动文件与会话基线，避免准备失败先切换状态/清历史。原导航职责和兼容 API 保持，原记录不代表当时所有激活失败均可恢复。

## 遗留 OPEN 项

- 项目/文件 CRUD 与删除级联属于独立数据边界，不由本任务授权。
