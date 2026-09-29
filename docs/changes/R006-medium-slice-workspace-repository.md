# R006：中等切片规格与工作区 Repository 边界

状态：DONE
类型：HARNESS / ARCHITECTURE
所属阶段：架构边界渐进迁移
服务的核心理念：用可一起审查、验证和回滚的完整职责边界提高整体重构推进效率；同时保持旧入口、数据安全与作者手工意图，避免为追求速度进行大爆炸改写。
最后核对：2026-09-12 / 基线 504796a + R001–R006 working tree

## 用户任务

用户要求继续重构，并从本任务开始将后续修改规格调整为“中等切片”，相应修改项目提示词/Harness。中等切片应一次迁移完整职责边界与真实调用者，而不是继续把每个几十行基础机制单独拆成任务。

## 现状与复现

- R003–R005 分别提取了原始存储介质、历史栈和事件总线，均安全全绿，但属于偏微型基础切片。
- 当前 Harness 只要求“可一起审查、验证和回滚”，没有明确默认中等规模、真实调用者迁移和防止过度碎片化。
- `WorkspacePersistence` 已拥有稳定键与原始文本读写；`Store` 仍直接承担持久化工作区的 JSON 解析/序列化，并在自动保存、显式保存、启动加载、项目导入、工作区导入和修改包导入中重复编排介质调用。
- 现有真实入口测试已经覆盖上述保存/加载/导入路径的成功、失败原子性、历史、未知字段和手工布局保真。

## 本次决定

1. 在 `AGENTS.md`、维护 Skill、任务路由、改动记录模板、台账说明和 Harness 使用提示中确立默认“中等切片”规格。
2. 中等切片必须包含一个完整职责或行为边界、至少一个真实生产调用者/入口迁移、直接契约测试、兼容回归和独立回滚；纯 Harness/文档/决策任务以完整规则闭环替代生产调用者要求。
3. 同风险、同回滚边界的相邻微改应合并；不同产品语义、数据迁移或独立回滚边界不得为了凑规模强行捆绑。
4. 微切片只用于紧急数据安全修复、阻塞性 Harness 修复、无法再合并的独立风险点或用户明确要求；超大任务仍按可独立验证/回滚边界拆分。
5. 本任务以首个中等实例建立 `WorkspaceRepository`：在 R003 介质适配器之上拥有持久化工作区的 JSON 解析、序列化、读取和写入。
6. 一次迁移自动保存、显式保存、启动加载、旧项目读取、项目导入、工作区导入和修改包导入的真实调用者；`Store.*` 入口及业务校验/规范化/错误文案/提交顺序不变。

## 中等切片检查

- 完整职责边界：持久化工作区 Repository，加上项目默认切片规格的完整 Harness 路由。
- 真实调用者/入口：自动保存、显式保存、启动加载、旧项目读取、项目导入、工作区导入、修改包导入。
- 直接契约测试：Repository 的解析、序列化、精确文本写入、缺失值和异常透传。
- 兼容回归：工作区/项目/旧单文件/修改包导入、保存反馈、重载历史、数据保真及全部既有交互测试。
- 独立回滚：恢复 Store 对 `WorkspacePersistence` 的直接调用，移除 Repository 装配；Harness 规则可随本记录整体回滚。
- 未合并/拆分原因：Repository 的所有真实调用者共享同一数据风险和回滚边界，适合一次迁移；校验、规范化与 schema 属于不同风险边界，明确留后。

## 修改范围

- `AGENTS.md`：增加默认中等切片规格与例外。
- `.agents/skills/script-timeline-maintainer/SKILL.md`、`references/task-routing.md`、`assets/change-record-template.md`：更新执行路由和记录检查。
- `docs/HARNESS_USAGE.md`、`docs/changes/README.md`：更新人类可复用提示词与台账粒度说明。
- `docs/ARCHITECTURE.md`、`docs/DECISIONS.md`：登记中等切片迁移原则和 Repository 边界。
- `js/workspace-repository.js`：新增持久化工作区 Repository。
- `js/store.js`：迁移全部持久化工作区读写调用者，保留业务编排。
- `index.html`、`tests/_smoke*.html`：在 Store 前显式装载 Repository；历史 smoke 仅机械补脚本顺序。
- `tests/workspace-repository-test.js`、`tests/beat-ripple-test.js`、`run-checks.ps1`、`docs/TESTING.md`：新增契约测试并补齐直接装配依赖。
- `docs/changes/INDEX.md`、`docs/CURRENT_STATE.md` 与本记录：同步任务状态与验证。

## 非目标

- 不改变任何工作区、项目、文件或修改包 schema。
- 不移动或改变业务校验、normalize/migrate、扩展字段规则、稳定 ID、正文、引用或布局语义。
- 不改变错误文案、自动保存时机、导入冲突、先持久化后提交、历史或事件顺序。
- 不引入文件系统/异步存储、备份策略、加密、ES Module、构建工具或第三方库。
- 不触碰 `gap/pos`、真实用户数据、删除级联或引擎边界。
- 不把“中等切片”定义为固定行数/文件数，也不允许为凑规模捆绑不同风险。

## 受影响数据与兼容夹具

- Repository 只处理持久化工作区的原始 JSON 文本与内存对象；不筛选、重命名或规范化字段。
- 当前工作区键和旧项目键仍由 R003 的介质适配器拥有并保持逐字不变。
- 使用现有固定夹具验证未知字段、稳定 ID、正文、引用、端口、折点、`yOff` 和轨道尺寸。

## 允许的规范化变化或迁移

无。本任务不新增任何规范化或数据迁移。

## 事务与撤销边界

- 写入异常必须透传给 Store 的既有错误处理；任何候选工作区仍须持久化成功后才能提交内存。
- 保存不新增历史；成功导入和切换文件的历史行为不变。

## 手工意图保护

Repository 使用原生 JSON 完整序列化，不识别或改写作品字段；手工布局与未知字段继续由既有真实入口数据矩阵保护。

## 验收步骤

1. Repository 纯 Node 测试覆盖当前/旧版读取、缺失值、解析异常、序列化、对象保存、预序列化精确写入和介质异常透传。
2. Store 中持久化工作区读写全部经 Repository，介质键仍只属于 `WorkspacePersistence`。
3. 工作区、项目、旧单文件与修改包的成功/失败真实入口测试全部通过，失败保持内存、历史和存储不变。
4. 数据往返、保存反馈、重载历史和全部横纵交互测试无回归。
5. Harness 冷启动能说明默认中等切片、真实调用者、直接测试、兼容回归、独立回滚和禁止强行捆绑。
6. `audit-project.ps1 -Strict`、Harness 自测、`run-checks.ps1 -RequireUi` 与 `git diff --check` 全部通过。

## 失败与回滚方式

- 恢复 Store 对 `WorkspacePersistence` 和 JSON 的原直接调用。
- 从产品和历史 smoke 装配中移除 `workspace-repository.js`，删除该文件与测试登记。
- 恢复本任务修改的 Harness/提示词段落与中等切片模板字段。
- 无需迁移或恢复用户数据，因为键、JSON 形状和提交顺序不变。

## Git 授权

默认只允许只读 Git 检查与本地文件修改；无 commit、push、branch 或其他 Git 写操作授权。

## 实际结果

1. 在项目入口、维护 Skill、任务路由、改动模板、台账说明、架构原则和 Harness 使用提示中建立了默认中等切片规格；明确了真实调用者、直接契约、兼容回归、独立回滚，以及微切片例外和禁止强行捆绑。
2. 新增 `WorkspaceRepository`，在 R003 原始介质适配器之上负责持久化工作区 JSON 的读取、解析、序列化、对象保存和预序列化文本写入；不拥有 schema、校验、规范化、迁移、事务或错误提示。
3. 自动保存、显式保存、启动加载、旧项目读取、项目导入、工作区导入和修改包导入的持久化调用全部迁移到 Repository；Store 公开入口、错误文案和先持久化后提交顺序保持不变。
4. 产品入口与 26 个历史 smoke 页显式装载 Repository；新增六项纯 Node Repository 契约测试，直接装载 Store 的测试同步显式装配依赖。
5. 首次契约运行发现测试使用跨运行域 `instanceof SyntaxError` 导致误判；改为稳定的 `error.name` 检查后，Repository 契约和产品行为均通过。该问题只在测试断言，不涉及产品修复。
6. 真实 Electron 完整检查为 17 PASS / 0 FAIL / 0 SKIP；活动态严格审计为 23 PASS / 0 WARN / 0 FAIL。
7. Harness 冷启动语义复核通过：能识别使命、架构终点、当前阶段/任务、中等切片五要素、微切片例外、禁止跨语义捆绑、数据红线与 Git 权限；未运行跨模型复验。
8. schema、规范化、兼容迁移、存储键、用户数据、历史、事件和用户可见行为均未改变。

## 具体改动清单

| 文件/数据 | 修改位置 | 改前 | 改后 | 原因 |
|---|---|---|---|---|
| `AGENTS.md` | 默认修改规格 | 未定义任务默认规模 | 中等切片五要素、合并/拆分规则与例外 | 防止重构过度碎片化 |
| 维护 Skill、task-routing、change-record-template | 执行路由与模板 | 只约束边界/状态 | 增加中等切片检查和闭环要求 | 让后续任务稳定执行新规格 |
| `docs/HARNESS_USAGE.md`、台账 README | 可复用提示与说明 | 使用“最小边界”表述 | 增加继续重构提示词和中等边界说明 | 对齐用户操作入口 |
| `js/workspace-repository.js` | 新文件 | Store 直接组合 JSON 与介质调用 | 持久化工作区 Repository | 闭合持久化职责边界 |
| `js/store.js` | 七类保存/加载调用者 | 直接调用 Persistence 并解析/序列化 | 全部经 Repository；业务规则留在 Store | 真实调用者迁移 |
| `index.html`、26 个 `_smoke*.html` | 脚本顺序 | 无 Repository | 在 Store 前显式装配 | 保持生产与历史入口可用 |
| `tests/workspace-repository-test.js` | 新文件 | 无 Repository 契约 | 六项解析/序列化/异常契约 | 直接测试新边界 |
| `tests/beat-ripple-test.js` | Store 装配 | 三项显式依赖 | 增加 Repository 依赖 | 对齐真实入口 |
| `run-checks.ps1`、`docs/TESTING.md` | 测试注册 | 15 个 `*-test.js` | 登记第 16 个测试文件 | 统一验证入口 |
| `docs/ARCHITECTURE.md`、`docs/DECISIONS.md` | 迁移原则与结构事实 | 微切片规格未决、仅原始介质边界 | 中等切片默认与 Repository 边界 | 权威文档对齐 |
| `docs/changes/INDEX.md`、`docs/CURRENT_STATE.md`、本记录 | 台账与动态状态 | R006 活动中 | R006 完成并恢复空闲态 | 可审计交接 |

## 审查提示

- 最需要复核的行为：所有候选导入仍先成功写入后提交内存；Repository 不吞异常、不规范化数据。
- 未改变但容易被误认为改变的内容：数据校验、错误文案、兼容迁移、用户可见行为和 Store 公共入口仍保持原样。

## 2026-09-17 验证范围澄清

本任务迁移 Repository 调用，保留了当时的加载/导入编排；既有回归通过不能推断所有输入与激活失败原子性。损坏存档覆盖保护由 R015 补齐，导入写盘后激活失败由 R016 补齐；本记录历史结果只代表当时注册测试范围。

## 遗留 OPEN 项

- Repository 的业务校验、normalize/migrate 与备份策略属于后续独立边界，不在本任务扩大。
