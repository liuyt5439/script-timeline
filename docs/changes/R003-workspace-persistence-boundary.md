# R003：工作区持久化适配器与兼容边界

状态：DONE
类型：ARCHITECTURE
所属阶段：架构重构启动与基线
服务的核心理念：UI、领域计算、事务和持久化职责清晰；通过保留旧入口与真实数据回归，在渐进迁移中长期保护作品数据和作者手工意图。
最后核对：2026-09-12 / 基线 504796a + R001/R002 working tree

## 用户任务

用户确认按推荐启动并推进 R003：选择持久化边界作为首条架构切片，建立可测试、可兼容、可独立回滚的工作区存储适配器。

## 现状与复现

- `js/store.js` 同时拥有工作区状态、事务/历史、领域操作、JSON 序列化以及 `localStorage` 介质读写。
- 当前工作区键 `script-timeline-workspace-v2` 与旧版单项目键 `script-timeline-project-v1` 定义在 `Store` 内部。
- 自动保存、显式保存、启动加载、工作区导入、项目导入与修改包导入都直接调用 `localStorage`。
- 001–007 已从真实 `index.html` 入口验证导入失败不覆盖、未知字段保留、显式保存反馈、重载恢复和历史边界，可作为本切片的安全基线。

## 本次决定

1. 新增无业务语义的工作区持久化适配器，只拥有当前/旧版存储键以及原始文本读取、当前文本写入。
2. `Store` 继续拥有 JSON 解析/序列化、结构校验、兼容规范化、迁移判断、事务/历史、错误提示与内存提交顺序。
3. `Store.init`、`Store.save`、导入导出及其返回值和错误文案保持兼容；现有 UI 和外部调用者无需迁移。
4. 保持原生 IIFE 与脚本顺序，不引入构建工具、ES Module 或 schema 变化。
5. 为适配器增加脱离页面可运行的契约测试，并继续用现有真实入口测试验证集成行为。

## 修改范围

- `js/workspace-persistence.js`：新增存储介质适配器。
- `js/store.js`：把直接 `localStorage` 读写替换为适配器调用，不移动业务规则。
- `index.html`：在 `store.js` 前装载适配器。
- `tests/workspace-persistence-test.js`：新增适配器公开契约测试。
- `tests/beat-ripple-test.js`：补齐直接装载 `Store` 时的新显式依赖。
- `tests/_smoke*.html`：仅机械补齐历史参考页的适配器装载顺序，不修改断言或继续扩展复制式测试。
- `.agents/skills/script-timeline-maintainer/scripts/run-checks.ps1`、`docs/TESTING.md`：登记测试入口。
- `docs/ARCHITECTURE.md`、`docs/changes/INDEX.md`、`docs/CURRENT_STATE.md` 与本记录：同步真实边界和状态。
- `docs/DECISIONS.md`：登记持久化介质适配器边界。

## 非目标

- 不改变工作区、项目、文件或修改包 schema。
- 不改变 normalize/migrate、扩展字段透传、稳定 ID、正文、引用或布局规则。
- 不改变撤销/重做、自动保存时机、导入冲突处理或错误提示语义。
- 不迁移领域函数、项目 CRUD、序列化/反序列化业务规则或 UI。
- 不引入异步存储、文件系统存储、备份策略、加密、构建工具或模块系统。
- 不触碰 `gap/pos`、删除级联或真实用户数据。

## 受影响数据与兼容夹具

- 只接触原始持久化文本的读写路径；内存对象和导出 JSON 形状不变。
- 当前键与旧版键必须逐字保持。
- 继续使用工作区、项目、旧单文件、修改包、未知字段、正文、引用与手工布局固定夹具验证。

## 允许的规范化变化或迁移

无。本切片不新增规范化或迁移行为。

## 事务与撤销边界

- 写入失败必须在内存提交前抛出或返回失败，并保持工作区、活动文件、undo/redo 与已存文本不变。
- 显式保存仍不新增历史；成功导入后的历史清理行为保持原样。

## 手工意图保护

轨道尺寸、端口、折点、标签偏移、`yOff`、正文、引用和未知字段只作为既有序列化文本透传；适配器不得解析、筛选或重写字段。

## 验收步骤

1. 适配器契约测试验证两个既有键、精确文本读写、缺失值、介质异常透传和无 JSON 业务逻辑。
2. 现有导入真实入口测试验证所有失败路径不覆盖，成功路径和未知字段行为不变。
3. 数据往返、保存反馈与保存重载真实入口测试全部通过。
4. 全部既有 Node 与 Electron 测试无回归，无 console/page error、超时或非零退出码。
5. `audit-project.ps1 -Strict`、Harness 自测、`run-checks.ps1 -RequireUi` 与 `git diff --check` 通过。

## 失败与回滚方式

- 恢复 `store.js` 的直接 `localStorage` 调用与 `index.html` 原脚本顺序。
- 删除 `js/workspace-persistence.js` 与对应测试登记。
- 不需要迁移或恢复任何用户数据，因为存储键与序列化文本格式不变。

## Git 授权

默认只允许只读 Git 检查与本地文件修改；无 commit、push、branch 或其他 Git 写操作授权。

## 实际结果

1. 新增 `window.WorkspacePersistence`，只拥有两个既有稳定键与原始文本读写；适配器不解析 JSON、不规范化数据、不处理事务和提示。
2. `Store` 的自动保存、显式保存、启动加载、项目导入、工作区导入与修改包导入全部改经适配器访问介质；`Store.*` 公开入口、返回值、错误文案和先持久化后提交的顺序保持不变。
3. `index.html` 与历史 `_smoke*.html` 页面都在 `store.js` 前显式装载适配器；未修改旧 smoke 断言，也未把它们继续扩展为新测试。
4. 新增五项纯 Node 适配器契约测试，覆盖稳定键、分路读取、缺失值、精确文本写入和异常透传；直接装载 Store 的测试也改为显式装载依赖。
5. 受限环境运行结果为 6 PASS / 0 FAIL / 8 SKIP，SKIP 原因是 Chromium UI 进程被沙箱阻止；转入非受限隐藏 Electron 环境后完整验证为 14 PASS / 0 FAIL / 0 SKIP。
6. 存储键、JSON/schema、用户数据、规范化、导入冲突、历史、`gap/pos` 与所有用户可见行为均未改变。

## 具体改动清单

| 文件/数据 | 修改位置 | 改前 | 改后 | 原因 |
|---|---|---|---|---|
| `js/workspace-persistence.js` | 新文件 | 无独立介质边界 | 稳定键与原始文本读写适配器 | 从 Store 分离存储介质职责 |
| `js/store.js` | 保存、加载和三类导入写入点 | 直接访问 `localStorage` | 经 `WorkspacePersistence` 读写 | 保持业务编排，显式依赖介质端口 |
| `index.html` | 产品脚本装载顺序 | `util → store` | `util → workspace-persistence → store` | 保证生产入口依赖明确 |
| `tests/workspace-persistence-test.js` | 新文件 | 无适配器级契约测试 | 五项纯 Node 公开契约断言 | 低成本验证介质边界 |
| `tests/beat-ripple-test.js` | Store 测试装载 | 只装载 Store | 先装载持久化适配器 | 对齐显式依赖 |
| `tests/_smoke*.html` | 26 个历史参考页脚本顺序 | 直接装载 Store | 先装载持久化适配器 | 避免历史参考页意外失效 |
| `run-checks.ps1`、`docs/TESTING.md` | 测试注册与说明 | 12 个 `*-test.js` | 登记第 13 个测试文件 | 统一验证入口 |
| `docs/ARCHITECTURE.md`、`docs/DECISIONS.md` | 当前结构与决定 | Store 直接拥有 localStorage | 记录首条已落地介质边界 | 权威文档对齐代码事实 |
| `docs/changes/INDEX.md`、`docs/CURRENT_STATE.md`、本记录 | 台账与动态状态 | R003 未登记 | R003 完成并恢复空闲态 | 可交接、可审计 |

## 审查提示

- 最需要复核的行为：所有写入路径仍先成功持久化后提交候选内存；适配器不吞掉介质异常。
- 未改变但容易被误认为改变的内容：序列化、导入校验、兼容迁移和错误提示仍属于 `Store`。

## 遗留 OPEN 项

- 备份位置、时机和数量仍由 `docs/DATA_CONTRACT.md` 保持 OPEN。
- 异步或文件系统持久化不在本切片内。
