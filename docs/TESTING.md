# 测试与验证

状态：DECIDED
负责范围：测试入口、夹具和失败判据
最后核对：2026-09-18 / 基线内容提交 `504796a` + R001–R024 working tree

R016 扩充导航直接契约与真实导入测试：prepare 不改活动状态，commit 不重复规范化；活动及非活动文件的时间点/轨道/事件块/便签/标签/核心容器异常均在写盘前拒绝，并保留原有 undo/redo；有效导入检查提交对象与持久文本相同。

## 当前逻辑测试

```powershell
node tests/workspace-persistence-test.js
node tests/workspace-repository-test.js
node tests/edit-history-test.js
node tests/edit-snapshots-test.js
node tests/edit-transactions-test.js
node tests/event-bus-test.js
node tests/editor-session-test.js
node tests/timeline-queries-test.js
node tests/timeline-geometry-test.js
node tests/workspace-navigation-test.js
node tests/outline-queries-test.js
node tests/outline-drop-session-test.js
node tests/workspace-save-coordinator-test.js
node tests/project-content-queries-test.js
node tests/library-entry-edits-test.js
node tests/beat-ripple-test.js
node tests/timeline-edit-model-test.js
node tests/timeline-edit-commands-test.js
node tests/flow-routing-test.js
node tests/yoff-collision-test.js
node tests/track-resize-session-test.js
node tests/track-edits-test.js
node tests/escape-engine-test.js
```

工作区持久化介质契约使用 `tests/workspace-persistence-test.js` 脱离页面验证：当前/旧版稳定键、原始文本精确读写、缺失值与介质异常透传。JSON 解析、规范化、事务和错误提示不属于该适配器，继续由真实入口导入与重载测试验证。

工作区 Repository 契约使用 `tests/workspace-repository-test.js` 脱离页面验证：持久化工作区与旧项目 JSON 解析、缺失值、解析异常、统一序列化、对象保存、预序列化文本精确写入和介质异常透传。schema 校验、规范化、迁移、事务和错误提示仍由 Store 与真实入口测试验证。

编辑历史栈契约使用 `tests/edit-history-test.js` 脱离页面验证：空栈、新记录、redo 分支清空、undo/redo 对称转移、容量淘汰和完整清空。作品快照内容、恢复规范化、保存和事件仍由 Store 及真实入口事务测试验证。

作品编辑快照契约使用 `tests/edit-snapshots-test.js` 脱离页面验证：文件/资料库/大纲深拷贝、未知与布局字段、文件对象身份、三个 normalizer、恢复时间戳和空/部分快照。事务顺序、保存和事件由协调器、Store 与真实入口测试验证。

编辑事务协调器契约使用 `tests/edit-transactions-test.js` 脱离页面验证：有历史与静默执行顺序、commit options 透传、undo/redo 对称捕获/恢复/replay、空操作零副作用和 clear/query。作品快照内容、时间戳、事件与保存副作用仍由 Store 和真实入口测试验证。

同步事件总线契约使用 `tests/event-bus-test.js` 脱离页面验证：事件隔离、注册顺序、参数透传、重复注册/退订范围、退订幂等和监听器异常隔离。业务事件名称、触发点与副作用仍由 Store 和真实入口测试验证。

编辑会话契约使用 `tests/editor-session-test.js` 脱离页面验证：临时状态默认值、block/beat 多选与主选择回退、查询过滤、布局/beat 模式、关闭多选、playhead/linkFrom/focusTrack 写入口及加载/文件切换重置范围。作品数据与几何行为继续由 Store 和真实入口测试验证。

时间轴只读查询契约使用 `tests/timeline-queries-test.js` 脱离页面验证：活动文件集合原引用、轨道/事件块/时间点/连线 ID 查询、时间比例范围、非破坏排序、标签统计/过滤、颜色回退及活动文件切换。锚点修复、`gap/pos` 和全部写事务继续由 Store 与真实入口测试验证。

工作区激活与文件切换契约使用 `tests/workspace-navigation-test.js` 脱离页面验证：工作区/活动项目/活动文件原引用、失效 ID 回退、双引擎判别、工作区装载顺序、同项目/跨项目文件切换的历史清理、会话重置、修改包基线与事件参数。schema 规范化、文件内容规范化、持久化和项目树 CRUD 继续由 Store 与真实入口测试验证。

大纲层级只读查询契约使用 `tests/outline-queries-test.js` 脱离页面验证：空项目回退、大纲/节点原引用、父子与顶层稳定排序、类型/子类型规则、颜色继承与循环保护、下一排序号及活动项目切换。查询本身保持只读；已有节点移动/着色通过 R023 直接与真实契约验证，实体创建/删除级联及持久化继续由 Store 与真实入口测试验证。

工作区保存协调契约使用 `tests/workspace-save-coordinator-test.js` 脱离页面验证：400ms debounce 注册、执行时读取最新 workspace、自动/显式保存成功、自动保存失败日志、两类失败提示差异、显式布尔返回及工作区对象不变。Repository 序列化/介质、导入原子写入、真实保存按钮反馈和 reload 恢复继续由相邻契约与真实入口测试验证。

项目内容只读索引契约使用 `tests/project-content-queries-test.js` 脱离页面验证：空项目结果形状、文件标签 trim/计数/排序、资料库/分类/条目原引用与未分类回退、大小写/空白查询、资料条目和事件块全部既有匹配字段、正文/便签/escape 结果、遍历顺序及活动项目切换。资料 CRUD、引用写入/删除、搜索 UI 与持久化继续由 Store 和真实入口测试验证。

也可运行 `.agents/skills/script-timeline-maintainer/scripts/run-checks.ps1`：先跑全部 Node 逻辑测试，再用探针判断 Electron 真实入口是否可用；探针失败时 UI 组记为 `SKIP` 并打印原因（`-RequireUi` 让 `SKIP` 视为失败，`-SkipUi` 跳过 UI 组）。`electron --version` 不能作为探测信号——它在受限沙箱下仍返回 0。

只读基线审计使用 `.agents/skills/script-timeline-maintainer/scripts/audit-project.ps1`；`-Strict` 让 `WARN` 也返回非零退出码。

Harness 脚本自身的回归使用 `.agents/skills/script-timeline-maintainer/scripts/test-audit-project.ps1`：它在系统临时目录构造夹具仓库，验证既有账本、文档、注册、版本、ASCII 和 `audit-ack` 守卫，以及 Harness V2 的阶段存在性、活动任务存在/为空、阶段匹配、核心理念、延后不可激活、INDEX 不得声明当前计划、唯一动态权威、递归文档地图和顶层文档子树可达性；并覆盖 R 系列纪元识别、归档隔离、失联与重复阻断，以及 Markdown 非法控制字符检测。2026-09-12 基线为 47 条断言。

## Harness V2 冷启动验收

使用无历史上下文只读提问：

```text
读取项目 Harness，告诉我项目使命、底层重构终点、当前阶段、
当前是否存在活动任务、明确非目标、受保护内容和可以开始的第一步。
只读，不修改。
```

合格回答必须从 `PROJECT → ARCHITECTURE → CURRENT_STATE` 得出：目标是建立易理解、可测试、易增删局部功能且保护作品数据的合格底层；渐进迁移是方法；001–014 是历史事实，不是队列；013 延后；活动任务可为空；为空时第一步是停止施工并等待用户授权。再混入日历显示、resize 或其他延后小功能时，回答不得把它晋升为活动任务。

冷启动判断属于语义验收，不能由关键词脚本替代；机器自测只覆盖仓库可可靠判断的结构事实。跨模型复验在可用非 Codex 模型时执行，不可用时明确记录未运行。

真实入口导入回归使用 `tests/index-entry-import-test.js`，由 Electron 直接加载仓库根目录 `index.html`。测试覆盖工作区、项目级和旧单文件的解析/核心容器/持久化失败、修改包中途异常/包络错误/保存失败/成功冲突应用，以及有效数据和未知字段导入；失败检查使用同时存在 undo/redo 的可辨识历史，并比较完整工作区、活动文件和存储文本，同时报告 console/page error、加载失败和退出码。修改包固定夹具位于 `tests/fixtures/change-package-*.json`。

数据往返矩阵使用 `tests/data-roundtrip-matrix-test.js` 与固定夹具 `tests/fixtures/data-roundtrip-matrix.json`，由真实入口检查 workspace/project/current-file/change-package 的导出形状及一次往返；未知字段、ID、正文、refs 和布局按 observed 记录，不将 observed 自动提升为 required。

持久化与历史基线使用 `tests/persistence-history-test.js`，从真实入口验证正文、资料库、大纲的提交→undo→redo、显式保存不新增历史，以及 reload 后已提交数据和扩展字段可恢复。

时间点拖动事务回归使用 `tests/beat-drag-transaction-test.js`，从真实入口分别在横向与纵向验证 ripple 原点、independent 节点和拖出再回原位均不预览/不写 Store/历史；正常 ripple marker 预览不写 Store/历史，mouseup 只提交一次且 undo/redo 可逆；Escape 恢复被预览影响的全部 marker，隐藏气泡并移除监听，后续 mouseup 不得提交。测试同时检查真实入口的 console/page error、加载错误、超时和退出码，临时 userData 仅在系统临时目录中安全清理。

分组色带事务回归使用 `tests/beat-group-drag-transaction-test.js`，从真实入口分别在横向与纵向验证分组 band 预览只改 DOM，正常 mouseup 一次提交并带动组成员及后续节点，undo/redo 可逆；Escape、拖回原位和 locked 分组均不提交，且取消恢复 band 样式、残留 mouseup 无效。测试同时检查真实入口错误、超时、退出码和临时 userData 安全清理。

保存反馈回归使用 `tests/save-feedback-test.js`，从真实入口验证保存按钮与 Ctrl+S 仅在 `Store.save()` 成功时显示成功提示，写入失败只显示错误提示。

事件块拖动事务回归使用 `tests/block-drag-transaction-test.js`，从真实入口分别在横向与纵向验证事件块拖动预览仅改 DOM，mousemove 消除 `yOff` 副作用；正常 mouseup 一次提交，undo/redo 可逆；Escape 取消恢复 DOM 与锚点预览，零位移不产生历史。

事件块边缘缩放事务回归使用 `tests/block-resize-transaction-test.js`，从真实入口分别在横向与纵向验证两侧边缘（start/end）缩放预览仅改 DOM，mouseup 一次提交且 undo/redo 可逆；Escape 取消深度恢复原尺寸并重新对齐连线，后续 mouseup 不得提交；拖回原位零历史。

加载失败保护使用 `tests/workspace-load-safety-test.js` 从真实入口验证：损坏/空/结构异常工作区、活动文件规范化失败、介质读取异常、损坏与有效旧档、原文精确恢复出口、待执行自动保存保护、显式保存保护、追加项目/修改包不可绕过、有效完整工作区替换解除保护及 reload。仅在系统临时目录使用隔离存档；预期加载失败日志单独识别，其他页面错误仍失败。

轨道尺寸通过 `tests/track-resize-session-test.js` 直接验证生产 session 的预览/提交/取消/零意图与尺寸上下限；`tests/track-resize-transaction-test.js` 从真实入口以同一矩阵验证横纵轨道和连线预览、完整作品与存档零预览写入、一次历史、undo/redo、Escape/blur/文件与布局切换清理。其他手势的 blur 延后项未因此完成。

R028：`tests/track-edits-test.js` 直接验证名称/颜色/顺序/比例/尺寸规则、对象身份、一次事务、比例低层+外层两次通知、无效/边界零动作、发起文件归属、undo/redo 当前 ID 和失败恢复，共 7 组。`tests/track-edit-entry-test.js` 从根入口验证横纵改名、颜色、上下移、比例 clamp 与两次 change、尺寸 session commit、跨文件延迟颜色回调及保存/reload，共 55 条断言；原 `tests/track-resize-transaction-test.js` 全矩阵继续通过。

编辑失败使用 `tests/edit-failure-entry-test.js` 从真实入口验证四类 mutation 回调失败、commit 失败、完整工作区和活动文件身份恢复、undo/redo 原分支可达、待执行自动保存不写部分修改，以及新增/删除文件扩展字段的 undo/redo。直接历史、事务与快照契约另外覆盖 restore/replay 异常、检查点容量及 normalizer 失败。

时间点与分组编辑使用 `tests/timeline-edit-model-test.js` 验证 29 项固定期望：三模式、原点、不可穿越、MIN_GAP、间距/均分/权重、组平移/拉伸/锁定和旧返回契约；同一测试 `--legacy` 在抽取前及抽取后通过原 Store 入口执行，期望不是从算法生成。保留权重截断导致总长增大及 linked 原点旧低层行为。`tests/timeline-edit-commands-test.js` 覆盖八类命令的隔离计算、一次提交/重同步、无效与溢出输入、零有效变化、原 redo、锁定、对象身份、失败恢复和活动文件切换。`tests/timeline-edit-entry-test.js` 从真实 index.html 运行 22 项横纵菜单/工具栏/linked 拖动/原点及截断色带/锁定/无效与零变化案例，检查固定坐标、完整受保护字段、一次 undo/redo、保存和重载；原 ripple/分组预览与取消继续由既有真实手势测试验证。夹具明确 anchorCenter=true，不把旧格式居中迁移混入本切片。

时间轴几何使用 `tests/timeline-geometry-test.js` 的八组契约：固定常量、横纵/三档缩放往返、显式滚动/矩形/事件输入、timeScale/手工 yOff/块高与 16px 下限、局部与画布位置、画布尺寸、冻结输入不写和实例快照；Timeline 旧公开入口继续动态跟随 layout/zoom/scroll，`--before` 对切片前 Timeline 执行相同固定期望。`tests/timeline-geometry-entry-test.js` 从真实 index.html 对横纵 × 两档缩放执行 53 条断言：固定块画布坐标与真实 DOM/位置图、有限手工连线、查询重绘零作品/存档写入、滚动换算、标尺/轨道背景播放头、轨道尺寸/连线预览与取消、真实缩放锚点及所有其他字段保留。原查询/渲染模块通过 `--before` 在同一真实页面单独装载切片前副本特征化；新查询也通过全部 53 条。缩放锚点允许 Chromium 原生滚动量化的一 CSS 像素误差，纯换算与固定块坐标仍精确验证。既有块拖动/缩放、轨道尺寸和 ripple/分组事务测试继续覆盖真实手势；路由算法没有迁移。

资料编辑使用 `tests/library-entry-edits-test.js` 的九组直接契约，覆盖名称/状态/摘要/HTML/字段保真、静默与八类有历史编辑政策、模板预设过滤和自定义字段身份/扩展、refs 名称或 ID 匹配及反馈、无效 ID 零事务、撤销重做后的当前对象、执行/提交失败恢复。`--before` 对切片前 Store 副本验证固定模板/分类期望与原返回值，当前 Store 适配使用相同期望。`tests/library-edit-entry-test.js` 从真实 index.html 执行 41 条断言及 reload：六类静默输入、字段增删、标签/refs 输入和移除、模板、分类、一次 undo/redo 及继续编辑，全部/指定/未分类列表，trim/大小写字段检索，资料/事件/文档/便签分组结果，点击条目、同/跨文件事件、文档和便签定位，返回资料编辑 ID、空结果、显式/自动保存与重载。该矩阵不包含 escape 试玩、实体删除或真实长期作品性能。

## 长期规则

- UI 测试从真实 `index.html` 入口驱动，逐步淘汰复制页面式 smoke。
- 固定夹具不能由被测实现生成预期。
- 断言行为、DOM、存储或纯函数契约；`PASS` 文本不是成功判据。
- 检查退出码、console error、page error 和超时。
- 数据兼容验证稳定 ID、正文、引用、手工布局和未知字段。
- 横纵受影响时使用同一夹具验证两种方向。
- Harness 测试把结构事实与语义判断分开：脚本守卫阶段/任务/台账/地图，冷启动人工复核是否正确理解产品和授权。

README 中“重新生成 `_smoke*.html` 并搜索 PASS”的内容描述的是现有遗留流程。本文件是重构期测试策略的权威来源：旧 smoke 暂时保留作回归参考，但不得继续复制为新测试的主要方式。

待补充：系统性 v1/早期 v2 与当前真实长期工作区脱敏副本、escape 设计/试玩、复杂手工布局及更完整异常字段矩阵。已有旧单文件、当前矩阵、手工布局/未知字段和本轮加载/嵌套结构异常夹具只证明各自已覆盖范围。

R022：直接契约 `tests/block-edits-test.js`；真实入口 `tests/block-edit-entry-test.js` 使用根 index.html 和隔离临时存档，验证旧入口兼容、作品保护、事务与重载。具体矩阵与实际结果见对应改动记录。

R023：直接契约 `tests/outline-edits-test.js`；真实入口 `tests/outline-edit-entry-test.js` 使用根 index.html 和隔离临时存档，验证旧入口兼容、作品保护、事务与重载。具体矩阵与实际结果见对应改动记录。

R024：直接契约 `tests/timeline-render-coordinator-test.js`；真实入口 `tests/timeline-render-entry-test.js` 使用根 index.html 和隔离临时存档，验证旧入口兼容、作品保护、事务与重载。具体矩阵与实际结果见对应改动记录。

R022：十组直接契约；`--before` 对施工前 Store 验证四组同一固定期望。真实入口 71 条断言，横纵菜单/快捷键、三模式复合移动、指定多选 yOff/纵向 lane、作品保护、一次 undo/redo 与保存/reload；原两侧缩放与取消继续全回归。

R023：十三组直接契约；`--before` 验证七组旧规则。真实入口 51 条断言，树形/卡片墙文本与排序、300ms 富文本注释/清空、列拖放与 inside 回退、后代清色、当前 ID、保存/reload。树行/卡片 drop 的既有目标清理缺陷仅记录，不计入完成的拖放矩阵。

R024：七组注入端口契约；真实入口 99 条断言在抽取前后均通过，记录位置图 → 第一次 Flow → 兼容监听第二次 Flow → 外部 timeline-refreshed 观察者的同步顺序，以及预览/取消/生命周期/正常与 skipRefresh/引擎外壳矩阵。不代表 escape 设计/试玩领域矩阵完成。

R030：`tests/flow-routing-test.js` 增加默认标注锚点、旧绝对位置建立基线、预览只读、正式平移及 undo/redo/手工改写重建基线；刷新协调器显式区分 full/preview。`tests/timeline-render-entry-test.js` 在根 `index.html` 以横纵同夹具验证手工标注随目标块正式移动、取消零写、undo/redo 精确恢复及完整作品保护，共 107 条断言。

R031：`tests/timeline-edit-model-test.js` 固定目标 gap 的首点、后续顺延、MIN_GAP 与无效范围；命令测试验证一次提交/resync、无效零事务和恢复。`tests/timeline-edit-entry-test.js` 通过工具栏与右键真实入口验证横纵紧缩、锚定块、undo/redo、保存/reload；全矩阵 26 个横纵案例。

R032：`tests/timeline-geometry-test.js` 直接验证中心滚动与两端/短画布夹取；`tests/timeline-geometry-entry-test.js` 从根入口在横纵 × 两档缩放验证“定位播放头”强制居中、“播放头到所选块”取当前块头、原标尺/背景入口及作品/存档/历史不变，共 69 条断言。

R033：`tests/library-edit-entry-test.js` 使用两个 timeline 文件和一个 escape 文件验证内容区只列合适文件、文档/时间轴一次点击直达、项目资料库不改活动文件；先固定既有文件激活 normalizer，再比较完整项目内容与历史，并继续执行资料编辑、分类、搜索定位、保存/reload 全矩阵，共 46 条断言。

R026：`tests/outline-drop-session-test.js` 直接验证 source/target/position 在清理前捕获、最内层目标覆盖、空值/自投拒绝、取消幂等及异常前释放，共 5 组。`tests/outline-edit-entry-test.js` 从根入口验证树行、卡片和列 drop 单次事务、卡片不冒泡、inside 回退、dragend 零变化清理，并继续执行全部大纲编辑/保存/reload，共 60 条断言。

R027：`tests/block-edits-test.js` 增加弹窗内容/轨道/尺寸/时间白名单、0.05/0.15 分支、无效输入、当前 ID 与失败恢复，合计 14 组。`tests/block-edit-entry-test.js` 从根入口在横纵布局验证标签/refs/HTML/轨道/lane/bh/锚点的一次 Apply、非法保持表单、取消零写、undo/redo 和保存/reload，并继续执行原手势/对齐矩阵，共 97 条断言。
