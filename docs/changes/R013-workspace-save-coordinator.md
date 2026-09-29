# R013：工作区保存协调边界

状态：DONE
类型：ARCHITECTURE
所属阶段：架构边界渐进迁移
服务的核心理念：把自动保存与显式保存的统一写入、成功事件和失败反馈从全局 Store 分离，使保存可靠性可直接测试，同时保持本地数据格式、失败不覆盖和用户反馈语义。
最后核对：2026-09-15 / 基线 504796a + R001–R012 working tree

## 用户任务

用户明确授权继续下一个中等切片。本任务迁移工作区保存协调边界，不改变现有保存时机、数据格式或用户行为。

## 现状与复现

- R006 的 `WorkspaceRepository` 已拥有工作区 JSON 序列化和介质写入，但 Store 仍分别内联自动保存与显式保存的调用、`saved` 事件、失败提示、自动保存错误日志和显式保存布尔结果。
- `touch()`、undo/redo replay 与项目树 `wsTouch()` 调用 400ms debounce 自动保存；app 保存按钮/Ctrl+S 和若干表单关闭入口调用同步 `Store.save()`。
- 自动保存失败当前记录 `console.error('保存失败', error)` 并提示错误；显式保存失败只提示并返回 false，调用 UI 因此不显示“已保存”。这些差异必须保留。
- 工作区/项目/修改包导入的预序列化原子写入走 Repository 直接路径，不属于普通保存协调器。
- 修改前严格审计为 21 PASS / 0 WARN / 0 FAIL；完整检查为 23 PASS / 0 FAIL / 0 SKIP。

## 本次决定

1. 新增 `WorkspaceSaveCoordinator`，拥有普通工作区自动保存与显式保存的成功/失败流程；Repository、当前工作区 getter、事件、提示、日志和 debounce 由 Store 注入。
2. 自动保存仍在创建时以 400ms 交给现有 `U.debounce`，执行时读取最新 workspace，成功发 `saved`，失败记录日志和错误提示且不抛出。
3. 显式保存仍同步读取最新 workspace，成功发 `saved` 并返回 true；失败只提示错误、返回 false，不记录自动保存专用日志。
4. Store 保留 `Store.save()` 兼容入口以及原有所有 schedule 调用点；导入原子写入继续直接使用 Repository。

## 修改范围

- `js/workspace-save-coordinator.js`：新增普通工作区自动/显式保存协调边界。
- `js/store.js`：装配协调器，委托 `scheduleSave` / `flushSave`，保留调用时机与旧 `Store.save`。
- `index.html`、`tests/_smoke*.html`：在 Store 前显式装载协调器；历史 smoke 仅机械补脚本顺序。
- `tests/workspace-save-coordinator-test.js`：新增纯 Node 保存契约测试。
- `tests/beat-ripple-test.js`、`run-checks.ps1`、`docs/TESTING.md`：补齐 Store 测试装配和测试注册。
- `docs/ARCHITECTURE.md`、`docs/DECISIONS.md`、`docs/changes/INDEX.md`、`docs/CURRENT_STATE.md` 与本记录：同步真实边界和状态。

## 非目标

- 不改变 WorkspaceRepository、WorkspacePersistence、JSON 序列化、存储键或输出格式。
- 不改变自动保存触发点、400ms 延迟、显式保存同步返回、`saved` 事件名或错误文案。
- 不改变工作区/项目/单文件/修改包导入的预检、原子写入、错误包装或内存提交顺序。
- 不新增备份、重试、异步文件系统、保存队列、脏状态、版本号或恢复策略。
- 不改变作品 schema、稳定 ID、正文、引用、未知字段、手工布局、历史或 UI 成功提示。

## 验收步骤

1. 纯 Node 测试覆盖 debounce 注册与 400ms、执行时读取最新 workspace、自动保存成功/失败、显式保存成功/失败、事件/提示/日志精确差异和异常不外抛。
2. Store 不再内联普通保存 try/catch；所有既有 `scheduleSave()` 调用点与 `Store.save()` API 保持。
3. 产品入口与全部历史页面在 Store 前装载协调器，缺失依赖时明确失败。
4. 真实入口保存反馈继续验证按钮/Ctrl+S 仅成功时提示“已保存”，失败提示错误且内存/历史/持久文本不变；持久化 reload、导入原子性及完整数据往返继续通过。
5. `audit-project.ps1 -Strict`、Harness 自测、`run-checks.ps1 -RequireUi` 与 `git diff --check` 全部通过。

## 失败与回滚方式

- 恢复 Store 内联的 debounced `scheduleSave` 与同步 `flushSave`，移除保存协调器装配。
- 移除产品/历史页面脚本引用、直接测试与检查注册。
- 回滚本记录列出的文档同步；没有数据迁移，既有存储内容无需恢复。

## Git 授权

默认只允许只读 Git 检查与本地文件修改；无 commit、push、branch 或其他 Git 写操作授权。

## 中等切片检查

- 完整职责或行为边界：普通工作区自动保存与显式保存的写入、成功事件、失败反馈和返回契约。
- 真实生产调用者/入口：全部 mutation/undo/redo 自动保存、项目树变更、表单关闭保存、保存按钮和 Ctrl+S。
- 直接契约测试：独立 Node 测试覆盖 debounce、动态 workspace、成功/失败和反馈差异。
- 兼容回归：原 schedule 调用点、`Store.save()`、保存反馈、持久化 reload、导入原子性和数据往返保持。
- 独立回滚：恢复 Store 两段内联保存函数并移除单一模块、脚本装配和测试登记即可。
- 为什么不应再拆小或与其他任务合并：自动与显式保存共享同一 Repository/工作区/成功事件，但失败反馈和返回契约必须并列验证；拆开会留下重复保存真值，合并导入/备份则跨越不同原子性和恢复边界。

## 受影响数据与兼容夹具

- 协调器把当前 workspace 原对象交给现有 Repository；不克隆、不规范化、不修改内存对象。
- 固定夹具中的工作区、项目、文件、稳定 ID、正文、引用、未知字段和手工布局必须保持相同序列化结果。

## 事务与撤销边界

- 保存不创建、清空或转移历史；自动保存继续在既有 commit/replay 后调度。
- 保存失败不得修改内存、历史或已有持久文本；显式返回 false 阻止 UI 成功提示。

## 实际结果

1. 新增 `WorkspaceSaveCoordinator`，集中普通自动/显式保存的 Repository 写入、`saved` 事件、错误反馈和显式布尔返回。
2. Store 注入动态 workspace getter、事件、运行时 toast/log 包装和原 `U.debounce`；全部 mutation/replay/wsTouch 调度点与 `Store.save()` 保持兼容。
3. 自动保存继续使用 400ms debounce，执行时读取最新 workspace；失败记录原 console error 并提示，且不抛出。
4. 显式保存继续同步返回 true/false；失败只提示不记录自动保存日志，app.js 因此仍只在成功时显示“已保存”。
5. 工作区/项目/修改包导入的预序列化原子写入继续直接走 Repository，没有被普通保存协调器接管。
6. 新增六项纯 Node 契约测试；产品入口与 26 个历史 smoke 页全部显式装载协调器。
7. 完整验证为 24 PASS / 0 FAIL / 0 SKIP；保存反馈、reload、导入失败保护、历史、稳定 ID、正文、引用、未知字段和手工布局均无回归。

## 具体改动清单

| 文件/数据 | 修改位置 | 改前 | 改后 | 原因 |
|---|---|---|---|---|
| `js/workspace-save-coordinator.js` | 新文件 | 普通保存流程内联在 Store | 独立自动/显式保存协调边界 | 形成直接可测职责 |
| `js/store.js` | 依赖装配与保存区 | 两段内联 try/catch | 创建协调器并保留 schedule/save 别名 | 迁移全部真实保存调用者 |
| `index.html`、26 个 `tests/_smoke*.html` | Store 前脚本顺序 | 无保存协调器 | 显式装载 `workspace-save-coordinator.js` | 保持全部页面入口可运行 |
| `tests/workspace-save-coordinator-test.js` | 新文件 | 无直接保存协调契约 | 六项 debounce/成功/失败/对象不变测试 | 防止保存语义漂移 |
| `tests/beat-ripple-test.js` | Store 测试装配 | 无保存协调器依赖 | Store 前加载新模块 | 保持 Store 写算法兼容回归 |
| `run-checks.ps1`、`docs/TESTING.md` | 测试入口 | 22 个 `*-test.js` | 注册第 23 个测试文件与契约说明 | 统一验证入口 |
| `docs/ARCHITECTURE.md`、`docs/DECISIONS.md` | 当前结构与决定 | 普通保存协调属于 Store | 记录保存边界与导入保留路径 | 权威文档对齐 |
| `docs/changes/INDEX.md`、`docs/CURRENT_STATE.md`、本记录 | 台账与状态 | R013 活动中 | R013 完成并恢复空闲态 | 可审计交接 |

## 审查提示

- 最需要复核的行为：自动/显式失败差异、运行时读取最新 workspace、400ms debounce、`saved` 参数和显式布尔返回。
- 未改变但容易被误认为改变的内容：导入流程仍直接写预序列化文本；UI 的“已保存”成功提示仍由 app.js 根据返回值决定。

## 2026-09-17 保存保护后续修正

R015 后续为普通保存增加执行时加载保护门：加载失败状态下自动保存零写入，显式保存返回 false 并提示；有效完整工作区替换或正常加载解除保护。保存不修改输入与“启动读错之后能否保存”是不同契约，本任务原测试仅验证前者和普通保存流程。

## 遗留 OPEN 项

- 备份、重试、脏状态和异步存储属于产品/持久化决策，不由本普通保存边界授权。
