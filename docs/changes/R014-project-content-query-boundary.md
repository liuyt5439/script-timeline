# R014：项目内容只读索引边界

状态：DONE
类型：ARCHITECTURE
所属阶段：架构边界渐进迁移
服务的核心理念：把项目内文件标签、资料库定位和跨内容检索从全局 Store 分离，使引用与定位所需的只读索引可直接测试，同时不改变作品事实、引用或删除语义。
最后核对：2026-09-15 / 基线 504796a + R001–R013 working tree

## 用户任务

用户明确授权继续下一个中等切片。本任务迁移项目内容只读索引，不改变现有检索、资料库或项目树产品语义。

## 现状与复现

- Store 直接实现活动项目文件标签计数、资料库/分类/条目定位、条目分类回退，以及跨资料条目、事件块、正文、便签和 escape 的 `searchProject()`。
- projects、library 与 app 通过这些查询渲染筛选器、引用名称、搜索结果和跳转目标；资料库写命令也复用分类/条目定位。
- 这些函数只读取活动项目并返回原对象或结果包装，适合组成“项目内容只读索引”；模板/status 配置、CRUD、引用写入和删除级联不属于本边界。
- 修改前严格审计为 21 PASS / 0 WARN / 0 FAIL；完整检查为 24 PASS / 0 FAIL / 0 SKIP。

## 本次决定

1. 新增 `ProjectContentQueries`，通过注入活动项目 getter 与 HTML 去标签函数，拥有文件标签、资料库定位与项目检索。
2. Store 创建查询实例，原 `allFileTags/library/libCategoryById/libEntryById/libEntryCategory/searchProject` 入口保持同名、同原对象引用、同结果形状和遍历顺序。
3. 保持检索语义：trim + 小写包含匹配；资料条目匹配 name/summary/tags/fields/html；事件块匹配 title/html/tags/note；正文、便签和 escape 按原字段匹配。
4. 保持空查询/无活动项目返回五类空数组；不新增大纲搜索、排序、去重、高亮或模糊匹配。

## 修改范围

- `js/project-content-queries.js`：新增项目文件标签、资料库定位与跨内容检索边界。
- `js/store.js`：装配查询实例并委托原六类查询入口。
- `index.html`、`tests/_smoke*.html`：在 Store 前显式装载查询模块；历史 smoke 仅机械补脚本顺序。
- `tests/project-content-queries-test.js`：新增纯 Node 直接契约测试。
- `tests/beat-ripple-test.js`、`run-checks.ps1`、`docs/TESTING.md`：补齐 Store 测试装配和测试注册。
- `docs/ARCHITECTURE.md`、`docs/DECISIONS.md`、`docs/changes/INDEX.md`、`docs/CURRENT_STATE.md` 与本记录：同步真实边界和状态。

## 非目标

- 不迁移或改变资料库分类/条目的创建、重命名、模板切换、移动、删除及引用清理。
- 不改变 `LIB_TEMPLATES`、`LIB_STATUSES`、资料库 schema、normalize、稳定 ID、正文、引用或未知字段。
- 不新增/删除搜索范围，不改变匹配、大小写、去标签、结果顺序、包装形状或跳转 UI。
- 不把大纲查询并入项目内容索引，不改变 timeline/escape 领域语义。
- 不改变持久化、历史、事件、保存或页面 DOM。

## 验收步骤

1. 纯 Node 测试覆盖空项目、标签 trim/计数/排序、资料库与分类/条目原引用、未分类回退、空查询、全部五类搜索结果、匹配字段、结果顺序和活动项目切换。
2. 查询不修改 files/library/blocks/document/notes/escape 或任何字段；结果包装保持 file/block/note 原引用。
3. Store 不再内联实现本任务查询，原公开 API 保持；现有资料库写命令继续复用同一分类/条目定位。
4. 产品入口与全部历史页面在 Store 前装载查询模块；真实入口继续覆盖资料库筛选/搜索/引用、大纲、项目树、导入往返、持久化、撤销/重做、错误和超时。
5. `audit-project.ps1 -Strict`、Harness 自测、`run-checks.ps1 -RequireUi` 与 `git diff --check` 全部通过。

## 失败与回滚方式

- 恢复 Store 内联的文件标签、资料库定位、分类回退和 `searchProject()`，移除查询模块装配。
- 移除产品/历史页面脚本引用、直接测试与检查注册。
- 回滚本记录列出的文档同步；查询只读且没有数据迁移，无需恢复用户数据。

## Git 授权

默认只允许只读 Git 检查与本地文件修改；无 commit、push、branch 或其他 Git 写操作授权。

## 中等切片检查

- 完整职责或行为边界：项目内文件标签、资料库对象定位和跨文件内容检索的只读索引。
- 真实生产调用者/入口：Projects 文件标签面板、Library 资料筛选/编辑/引用/搜索跳转、App 引用显示及资料库写命令。
- 直接契约测试：独立 Node 测试覆盖全部查询类别、搜索字段/形状/顺序和只读约束。
- 兼容回归：Store 原六类入口、资料库/项目树真实交互及全部 Electron 入口保持。
- 独立回滚：恢复 Store 查询函数并移除一个新模块、脚本装配和测试登记即可。
- 为什么不应再拆小或与其他任务合并：标签、资料定位和搜索共同服务项目内索引/引用定位，且共享活动项目、只读风险与回滚；再拆会留下多个索引真值，合并 CRUD/删除或模板规则则跨越事务与数据风险。

## 受影响数据与兼容夹具

- 只读取活动项目 files/library 及各文件 blocks/document/notes/escape；不克隆、不规范化、不持久化、不修改字段。
- 固定夹具中的稳定 ID、正文、引用、未知字段、标签、资料字段、便签、escape 数据和手工布局必须保持。

## 事务与撤销边界

查询不进入历史；资料库写操作继续由现有 `mutateLib` 管理一次提交和 undo/redo。

## 删除、引用与恢复边界

本任务不执行、迁移或改变资料条目删除及跨文件引用清理；不新增搜索索引缓存。回滚仅恢复代码路径。

## 实际结果

1. 新增 `ProjectContentQueries`，集中活动项目文件标签、资料库/分类/条目定位、未分类回退和五类跨文件内容检索。
2. Store 注入活动项目函数与 `U.stripHtml`，原六类公开入口保持同名兼容；Projects、Library、App 与资料库写命令继续使用相同对象。
3. 搜索继续执行 trim + 小写包含匹配，保持全部原字段、文件/集合遍历顺序和 entries/blocks/documents/notes/escapes 结果形状。
4. 查询结果保留 file/block/note/entry 原引用，不修改项目、标签、资料、正文、便签、escape、引用或布局字段。
5. 新增七项纯 Node 契约测试；产品入口与 26 个历史 smoke 页全部在 Store 前显式装载查询模块。
6. 当时完整检查为 25 PASS / 0 FAIL / 0 SKIP；直接契约覆盖项目标签与资料/检索查询，真实入口回归覆盖导入往返、持久化、保存、历史及横纵手势。资料筛选/检索 UI 与 escape 设计/试玩未形成完整操作矩阵，不能据此称其均无回归。

## 具体改动清单

| 文件/数据 | 修改位置 | 改前 | 改后 | 原因 |
|---|---|---|---|---|
| `js/project-content-queries.js` | 新文件 | 项目索引查询内联在 Store | 独立标签/资料/检索只读索引 | 形成直接可测职责 |
| `js/store.js` | 依赖装配、文件标签、资料库与检索区 | 内联六类查询 | 创建查询实例并保留兼容别名 | 迁移真实生产入口 |
| `index.html`、26 个 `tests/_smoke*.html` | Store 前脚本顺序 | 无项目内容查询模块 | 显式装载 `project-content-queries.js` | 保持全部页面入口可运行 |
| `tests/project-content-queries-test.js` | 新文件 | 无直接索引契约 | 七项标签/资料/检索测试 | 防止项目索引语义漂移 |
| `tests/beat-ripple-test.js` | Store 测试装配 | 无项目内容查询依赖 | Store 前加载新模块 | 保持 Store 写算法兼容回归 |
| `run-checks.ps1`、`docs/TESTING.md` | 测试入口 | 23 个 `*-test.js` | 注册第 24 个测试文件与契约说明 | 统一验证入口 |
| `docs/ARCHITECTURE.md`、`docs/DECISIONS.md` | 当前结构与决定 | 项目内容索引属于 Store | 记录只读索引与保留写模型 | 权威文档对齐 |
| `docs/changes/INDEX.md`、`docs/CURRENT_STATE.md`、本记录 | 台账与状态 | R014 活动中 | R014 完成并恢复空闲态 | 可审计交接 |

## 审查提示

- 最需要复核的行为：标签同数排序、未分类回退对象、搜索匹配字段/原引用/遍历顺序、escape JSON 匹配及空查询形状。
- 未改变但容易被误认为改变的内容：大纲不在全局检索范围；模板/status、资料 CRUD 和引用删除仍属于原 Store 路径。

## 2026-09-17 测试证据范围澄清

直接契约已覆盖标签、资料定位和全部五类搜索结果；既有 Electron 回归覆盖导入、数据往返、保存、历史及手势，不等于完整驱动了资料筛选/搜索 UI 和 escape 设计/试玩。原“均无回归”概括应限于实际断言范围；真实长期作品规模与这些 UI 操作矩阵仍需单独补证。

## 遗留 OPEN 项

- 搜索排序/高亮/索引缓存及资料库 CRUD/删除级联需要另行授权，不由本只读索引任务延伸。
