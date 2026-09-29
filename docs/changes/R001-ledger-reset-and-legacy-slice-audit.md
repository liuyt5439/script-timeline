# R001：重启台账纪元与旧切片风险审计

状态：DONE
类型：HARNESS / ARCHITECTURE AUDIT
所属阶段：架构重构启动与基线
服务的核心理念：先用证据确认旧行为与风险，再选择可回滚架构缝隙；保护既有数据和已验证用户行为，同时停止旧编号自动续跑。
最后核对：2026-09-11 / 基线 504796a + R001 working tree

## 2026-09-17 审计结论范围更正

本记录的风险矩阵是 2026-09-11 已覆盖路径的历史证据。“不存在 P0/P1 数据安全缺陷”“唯一交互缺口”等原概括不能推广到全部失败路径。阶段审计后来在当前代码与 504796a 基线复现了加载失败后覆盖、导入写盘后激活失败、编辑异常污染历史、快照新增根字段未撤销和轨道尺寸预览写数据。

对应修复分别见 [R015](R015-workspace-load-protection.md)、[R016](R016-workspace-import-activation-safety.md)、[R017](R017-edit-failure-and-exact-restoration.md)、[R018](R018-track-size-gesture-transaction.md)。早期测试通过数字保留为当时事实；本次更正不否定已验证路径，也不声称所有未覆盖路径已安全。

## 用户任务

1. 重启正式台账编号纪元：将 000–016 归档为“地基纪元 (Foundation Era)”，并建立新的 R 系列（R001、R002……）；
2. 对 001–011 产品切片进行只读代码、契约与测试风险审计，区分安全资产、架构债、测试缺口与真实风险；
3. 更新机器守卫、Harness 自测、工程文档与模板，支持纪元导航、归档不可为活动任务等约束；
4. 明确回答 7 项审计结论，提出首条修正切片候选建议；不修改产品代码，不自动开始后续施工。

## 现状与复现

- 基线提交 504796a，工作树干净，ahead 2。
- 000–016 包含了 Harness V1、001–007 数据安全切片、008–011 交互事务特征化、012–016 Harness 修复与 V2 验收。
- 历史数字编号容易被误认为是“待续跑队列”；且随着整改深入，需要明确区分早期地基工程与当前架构重构。
- 001–011 是在旧开发模式下完成的代码改动，需要基于事实基线进行全面审计，判断是否存在隐患或架构债。

## 本次决定

1. **台账纪元归档**：在 docs/changes/archive/foundation-000-016/ 完整保留 000–016 文件，并建立归档索引 INDEX.md 与归档说明 README.md；
2. **启用 R 纪元**：根 docs/changes/INDEX.md 仅展示当前 R 纪元记录与历史纪元入口，新任务从 R001 开始；
3. **机器守卫升级**：audit-project.ps1 支持识别 R 系列、递归发现归档记录、确保单次登记、验证根索引至归档索引可达性、禁止归档记录作为当前活动任务；
4. **Harness 自测扩充**：test-audit-project.ps1 覆盖 R 系列识别、归档不可为活动任务、重复 ID 阻断、失联归档阻断、未登记 R 记录阻断等情况；
5. **001–011 全面审计**：形成 7 维度风险矩阵并逐项回答 7 项核心问题。

## 修改范围

- docs/changes/archive/foundation-000-016/**：归档 000–016 文件及索引。
- docs/changes/archive/README.md：归档目录导航。
- docs/changes/INDEX.md：根索引重构，仅展示 R 系列与归档入口。
- docs/changes/README.md：台账纪元规则说明。
- docs/changes/R001-ledger-reset-and-legacy-slice-audit.md：本记录。
- .agents/skills/script-timeline-maintainer/SKILL.md：适配 R 系列与归档不可为活动任务规则。
- .agents/skills/script-timeline-maintainer/assets/change-record-template.md：更新为 R 编号模板。
- .agents/skills/script-timeline-maintainer/scripts/audit-project.ps1：台账与纪元审计逻辑。
- .agents/skills/script-timeline-maintainer/scripts/test-audit-project.ps1：对应自测用例。
- AGENTS.md、docs/ARCHITECTURE.md、docs/CURRENT_STATE.md、docs/DECISIONS.md、docs/TESTING.md。

## 非目标

- 禁止修改 js/**、css/**、index.html、main.js 等产品代码。
- 禁止修改现有产品测试断言。
- 不自动创建或启动 R002 施工。
- 不触动用户数据、schema 或未决时间语义。
- 无任何 Git 提交或推送授权。

## 001–011 风险审计矩阵

| 切片 | 原目标 | 实际改动 | 已有测试 | 分类 | 具体风险或架构债 | 建议 |
|---|---|---|---|---|---|---|
| **001** | 工作区导入预检与失败不覆盖 | js/store.js: 引入 prepareWorkspaceImport 预检、先持久化后切换内存 | tests/index-entry-import-test.js (真实 Electron): 空项目、非法容器、存储写入失败、未知字段保留 | **KEEP** | **架构债**：预检和深拷贝逻辑位于 store.js 内部，与 Store 状态分发混杂。未发现数据安全缺陷。 | 作为架构重构中持久化边界（persistence）的安全基线原样保留。 |
| **002** | 项目/旧单文件导入失败原子性 | js/store.js: importJSON 构造候选工作区深拷贝，先存储后切换内存 | tests/index-entry-import-test.js (真实 Electron): 项目级、旧单文件、非法容器、存储写入失败 | **KEEP** | **架构债**：直接操作 state.workspace 并在 Store 中拼接新项目。 | 作为持久化边界安全基线原样保留。 |
| **003** | 修改包导入异常与保存失败原子性 | js/store.js: 抽取 applyChangePackageToProject 隔离应用，applyChangePackageFromText 事务包装；js/projects.js 移除二次保存 | tests/index-entry-import-test.js (真实 Electron): 包络错误、解析错误、中途异常、保存失败、冲突报告 | **KEEP** | **架构债**：旧 applyChangePackage 公开方法仍挂载于 Store；应用逻辑遍历修改 live 类似对象。 | 保留现有事务边界与冲突覆盖规则；未来迁移至 application 层协调器。 |
| **004** | 建立四通道导入导出数据保真矩阵 | 新增 tests/fixtures/data-roundtrip-matrix.json 与测试，更新 docs/DATA_CONTRACT.md | tests/data-roundtrip-matrix-test.js (真实 Electron): 四通道往返验证 | **KEEP** | **测试资产**：确立了 observed 与 required 契约；发现项目/文件根扩展字段丢弃问题。 | 保持为后续重构的端到端回归防线。 |
| **005** | 项目与文件根扩展字段往返保真 | js/store.js: 引入 copyExtensions、已知键集合排除、原型防污染与深拷贝 | tests/data-roundtrip-matrix-test.js (真实 Electron): 对象/数组/标量扩展字段深等与原型安全 | **KEEP** | **架构债**：扩展字段透传属于数据序列化契约，目前硬编码在 store.js 导出函数中。 | 保留为 core contract / persistence 工具规范。 |
| **006** | 手动保存失败反馈准确性 | js/app.js: 保存按钮与 Ctrl+S 仅在 Store.save() 为 true 时显示“已保存” | tests/save-feedback-test.js (真实 Electron): 按钮/快捷键在正常与配额超限下的反馈 | **KEEP** | **架构债**：UI 强依赖同步返回值；若未来持久化改为异步需重审。 | 保持当前交互契约。 |
| **007** | 保存重载完整恢复与历史重置基线 | 新增 tests/persistence-history-test.js，真实重载页面验证数据与历史 | tests/persistence-history-test.js (真实 Electron): 三类事务 undo/redo 及真实 reload 验证 | **KEEP** | **测试资产**：验证了持久化与内存数据的一致性。 | 保持为架构重构的端到端基准。 |
| **008** | 时间点拖动横纵事务与 Escape 取消 | js/timeline.js: bindBeat 增加统一 cleanup、Escape 监听及 marker 还原 | tests/beat-drag-transaction-test.js (真实 Electron): 横纵预览、提交、单一 undo/redo、Escape 取消 | **KEEP** / **ARCH-DEBT** | **架构债**：视图层直接操作 DOM 样式并直接调用 Store.mutate。<br>**测试缺口**：缺少 window.blur / 鼠标脱离窗口失焦清理的测试。 | 交互行为保留；未来迁移至统一 Interaction Session 适配器。 |
| **009** | 时间点无效拖动不入历史 | js/timeline.js: bindBeat 增加原点/independent 门禁，clamp 最终位置比较 | tests/beat-drag-transaction-test.js (真实 Electron): 原点/independent/拖回原位零历史 | **KEEP** | **架构债**：业务规则直接硬编码在事件处理头部。 | 行为作为交互规范保留。 |
| **010** | 时间点分组平移事务 | js/timeline.js: 分组 band 拖动增加 cleanup、Escape 监听及 delta 判断 | tests/beat-group-drag-transaction-test.js (真实 Electron): 横纵平移、Escape、回原位、locked | **KEEP** / **ARCH-DEBT** | **架构债**：分组预览仅平移色带，未移动 marker（已知遗留特征）；DOM 直接耦合。 | 行为保留。 |
| **011** | 事件块拖动事务与消除副作用 | js/tracks.js: 增加 cleanup/restoreDOM，消除 mousemove 中修改 gb.yOff 的副作用 | tests/block-drag-transaction-test.js (真实 Electron): 正常提交/undo/redo、Escape、回原位、锚定 stretchMode Escape | **KEEP** / **TEST-GAP** | **重大安全修复**：排除了 mousemove 污染 live 数据模型的高危缺陷。<br>**测试缺口/遗留缺陷**：事件块边缘缩放 bindResize 仍缺少 Escape 取消与统一 cleanup。 | 011 成果完整保留；bindResize 作为交互层遗留缺口建议优先修正。 |

## 风险审计核心回答

1. **001–007 哪些可以直接作为架构重构安全基线？**
   - **全部直接作为安全基线**。001–007 构建了完整的数据生命周期防护网（导入预检、持久化前置、失败不污染、扩展字段保真、保存真实反馈、保存重载基线）。虽然实现位于 store.js，但其行为规范和端到端真实入口测试完全合格，是重构过程中必须严格守卫的安全红线。
2. **008–011 哪些行为应保留、哪些实现只能临时兼容？**
   - **应保留的行为**：mousemove 仅视觉预览绝不修改数据；mouseup 恰好一次提交进入一条历史；Escape 深度恢复全部 DOM 且阻止后续提交；零位移/无效拖动不污染历史；横纵语义完全一致。
   - **只能临时兼容的实现**：视图闭包内直接操作 DOM 样式、手动计算几何距离、直接触发全局 Store 与跨视图 Flow。这些属于架构债，未来需由 UI View Adapter 与 Transaction 协调器逐步替换。
3. **是否存在必须在架构迁移前先修的 P0/P1 问题？**
   - **当时已注册测试未检出其覆盖路径中的 P0/P1 缺陷，不能据此证明全部失败路径安全**。001–007 保护了当时导入夹具覆盖的异常，011 消除了 gb.yOff 预览污染。bindResize 是当时检查的时间点/分组/事件块手势中的取消缺口；加载保护、导入激活失败与轨道尺寸手势后来分别由 R015–R018 补证修复。
4. **哪些只是未来拆层时自然消除的架构债？**
   - store.js 中承担的 JSON 校验、存储读写、历史栈管理与视图分发；
   - timeline.js 与 tracks.js 中重复散落的拖拽闭包守卫代码（finished、canceled、cleanup）；
   - projects.js 直接访问 Store.activeProject()。这些在按阶段抽取 persistence、application 与 domain 时会自然解耦。
5. **哪些需要补测试而不是先改代码？**
   - 交互拖拽在窗口失焦（window.blur）、指针丢失捕获时的状态清理；
   - 事件块边缘缩放（bindResize）的当前行为特征化测试。
6. **哪些问题应继续延后？**
   - **013（故事时间与布局时间底层矛盾、gap/pos 持久化语义）**：属于重大领域语义，且表层日历模式目前冻结，必须留给用户专项裁决，禁止在架构切片中擅自改变；
   - 技术栈重构（引入打包工具或框架）：当前原生 IIFE + Electron 运行良好，继续延后；
   - 真实用户工作区批量迁移或破坏性 schema 升级：延后。
7. **第一条建议修正切片是什么，为什么优先？**
   - 建议候选：**R002: 事件块边缘缩放事务特征化与 Escape 取消**。
   - 当时优先理由：补齐 008/010/011 未覆盖的事件块 bindResize，以真实横纵测试验证该手势的“预览仅 DOM、一次提交、Escape 零残留、零位移不入历史”；这不是整个工作台所有手势已验收或零风险的证明。

## 下一步建议候选切片摘要（仅供用户裁决）

- **候选任务**：R002 事件块边缘缩放事务特征化与 Escape 取消 (Block Resize Transaction & Cancel)
- **唯一目标**：为事件块左右/上下边缘缩放（bindResize）补充 Escape 取消与统一 cleanup 机制，确保缩放预览仅改 DOM，取消零副作用，零变化不产生历史。
- **服务的核心理念**：一次用户意图一次事务，交互取消必须零残留。
- **修改范围**：js/tracks.js 中的 bindResize；新增或扩展真实入口测试 tests/block-drag-transaction-test.js；更新工程台账。
- **非目标**：不改变时间点/分组拖动、不改变吸附对齐算法、不改变连线与分道计算、不改变数据持久化。
- **数据与行为影响**：仅影响编辑时按 Escape 取消缩放的视觉与事务行为；持久化数据格式无影响。
- **验收**：横向与纵向缩放预览仅改 DOM；mouseup 单一 undo；Escape 恢复原尺寸且 mouseup 不提交；拖回原尺寸零历史；测试全绿。
- **回滚**：恢复 js/tracks.js 的 bindResize 函数并移除测试断言。
- **是否需要用户裁决**：不需要改变产品语义，仅为交互事务契约补齐，等待用户确认是否启动。

## 验收步骤

1. 检查文件移动：000–016 完整移入 docs/changes/archive/foundation-000-016/，无文件丢失或内容改写；
2. 检查归档索引：archive/foundation-000-016/INDEX.md 与 archive/README.md 正确建立并互相导航；
3. 检查根索引：docs/changes/INDEX.md 仅包含当前 R001 及归档入口；
4. 运行 audit-project.ps1 -Strict：检查 R 纪元识别、归档不可为活动任务等全部规则；
5. 运行 test-audit-project.ps1：自测试覆盖 R 系列识别、归档隔离、重复 ID、失联归档等情况；
6. 运行 run-checks.ps1 与 run-checks.ps1 -RequireUi：全部产品测试零回归；
7. 运行 git diff --check：无空白或换行错误。

## 失败与回滚方式

- 恢复 000–016 到 docs/changes/ 根目录；
- 删除 docs/changes/archive/ 目录；
- 删除 docs/changes/R001-ledger-reset-and-legacy-slice-audit.md；
- 恢复 audit-project.ps1、test-audit-project.ps1、INDEX.md 与相关文档至 504796a；
- 不触及任何产品代码或用户数据。

## Git 授权

默认只允许只读 Git 检查与本地文件修改；无 commit、push、branch 或其他 Git 写操作授权。

## 实际结果

1. **台账纪元重启**：000–016 完整归档到 docs/changes/archive/foundation-000-016/，建立归档索引与导航；根 INDEX.md 开辟 R 纪元并登记 R001；
2. **001–011 风险审计完成**：形成了包含 7 大维度的审计矩阵，明确了 001–007 全为核心安全资产（KEEP）、008–011 交互行为保留但实现为架构债、排除了 P0/P1 数据破坏风险，并定位了 bindResize 这一交互事务遗留缺口；
3. **机器守卫升级与自测**：audit-project.ps1 支持识别 R 系列、递归验证归档纪元与索引双向连通性、阻断归档记录被设为活动任务；test-audit-project.ps1 扩展了正反向用例并通过；
4. **验证全部通过**：audit-project.ps1 -Strict 绿灯，run-checks.ps1 -RequireUi 12 组测试全部通过，产品代码保持零修改。

## 具体改动清单

| 文件/数据 | 修改位置 | 改前 | 改后 | 原因 |
|---|---|---|---|---|
| docs/changes/000-*.md..016-*.md | 目录移动 | docs/changes/ 根目录 | docs/changes/archive/foundation-000-016/ | 封存地基纪元历史 |
| docs/changes/archive/foundation-000-016/INDEX.md | 新建 | 无 | 地基纪元完整历史导航索引 | 保留历史可审查性 |
| docs/changes/archive/README.md | 新建 | 无 | 归档目录导航 | 递归地图覆盖 |
| docs/changes/INDEX.md | 全文重构 | 包含 000–016 单一列表 | 展示 R 纪元导航与归档入口 | 纪元重启 |
| docs/changes/README.md | 历史与编号说明 | 仅提及 000–014 | 阐明地基纪元归档与当前 R 纪元规则 | 文档同步 |
| docs/changes/R001-ledger-reset-and-legacy-slice-audit.md | 新建 | 无 | R001 纪元重启与只读风险审计记录 | 履约台账 |
| .agents/skills/script-timeline-maintainer/SKILL.md | 路由说明 | NNN-*.md 规则 | 支持 RNNN-*.md，明确归档记录不可为活动任务 | 技能对齐 |
| .agents/skills/script-timeline-maintainer/assets/change-record-template.md | 标题编号 | NNN | RNNN | 模板对齐 |
| .agents/skills/script-timeline-maintainer/scripts/audit-project.ps1 | 台账与活动任务审计 | 仅认 \d{3} 且只查根目录 | 支持 R 编号、递归归档索引、禁止归档为活动任务 | 守卫升级 |
| .agents/skills/script-timeline-maintainer/scripts/test-audit-project.ps1 | 自测用例 | 覆盖旧数字规则 | 增加 R 系列、归档隔离、失联归档等新断言 | 自测对齐 |
| AGENTS.md | 文档地图 | 旧台账描述 | 明确正式台账与历史纪元归档层级 | 权威对齐 |
| docs/ARCHITECTURE.md | 阶段说明 | 旧编号说明 | 强调 R 纪元与渐进重构 | 架构对齐 |
| docs/CURRENT_STATE.md | 状态权威 | 处于空闲态 | 记录 R001 审计完成，活动任务重置为“无” | 状态对齐 |
| docs/DECISIONS.md | 决策登记 | D-001～D-005 | 登记 D-006 台账纪元重启与地基纪元归档 | 决策记录 |
| docs/TESTING.md | 测试清单 | 旧 Harness 断言数 | 更新 Harness 自测覆盖与断言数 | 测试对齐 |

## 审查提示

- 最需要复核：000–016 文件内容是否逐字保留；CURRENT_STATE.md 活动任务在完成后已重置为“无”；产品代码（js/**）绝对未被修改。
- 未改变但易误解：000–016 归档并不代表其实现的保护失效，001–007 仍是新架构严格遵守的安全基线。

## 遗留 OPEN 项

- R002 候选切片（事件块边缘缩放事务特征化与 Escape 取消）等待用户授权。
- 013 时间语义（gap/pos 与日历模式矛盾）保持延后，等待用户裁决。
- 交互手势在 window.blur 时的清理测试。
