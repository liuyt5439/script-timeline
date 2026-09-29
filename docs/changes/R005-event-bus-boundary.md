# R005：Store 事件总线内核与兼容边界

状态：DONE
类型：ARCHITECTURE
所属阶段：架构边界渐进迁移
服务的核心理念：把无领域语义的事件注册与分发机制从全局 Store 中分离，使基础设施可独立理解、测试和替换，同时保持现有模块协作与用户数据不变。
最后核对：2026-09-12 / 基线 504796a + R001–R004 working tree

## 用户任务

用户在 R004 完成后再次授权继续推进下一条低风险架构切片。本任务选择 Store 事件总线内核，保留全部 `Store.on` / `Store.emit` 兼容入口和既有事件行为。

## 现状与复现

- `js/store.js` 内部直接拥有 listeners 字典、`on` 注册/退订和 `emit` 分发。
- `emit` 逐个调用监听器；单个监听器抛错时记录错误并继续后续监听器。
- Store 的各类业务操作继续决定何时发出 `change`、`workspace`、`project`、`selection`、`lib`、`saved` 等事件。
- 现有 UI 与模块都经 `Store.on` / `Store.emit` 协作，不应在本切片迁移调用者或改变事件命名。

## 本次决定

1. 新增纯 `EventBus` 内核，只拥有按事件注册、退订和同步分发机制。
2. 保持监听器注册顺序；同一函数重复注册后，一次退订继续移除该事件下全部相同引用。
3. 保持单个监听器异常由 `console.error` 记录且不阻断后续监听器。
4. `Store.on` 与 `Store.emit` 继续作为唯一产品兼容入口；所有业务事件触发点留在 Store。
5. 为事件内核增加脱离页面的公开契约测试，并用完整真实入口测试验证集成行为。

## 修改范围

- `js/event-bus.js`：新增同步事件总线内核。
- `js/store.js`：以 `EventBus` 替代内部 listeners 实现，继续导出 `on` / `emit`。
- `index.html`、`tests/_smoke*.html`：在 `store.js` 前显式装载新依赖；历史 smoke 仅机械补脚本顺序。
- `tests/event-bus-test.js`：新增纯 Node 契约测试。
- `tests/beat-ripple-test.js`：直接装载 Store 时补齐显式依赖。
- `.agents/skills/script-timeline-maintainer/scripts/run-checks.ps1`、`docs/TESTING.md`：登记测试入口。
- `docs/ARCHITECTURE.md`、`docs/DECISIONS.md`、`docs/changes/INDEX.md`、`docs/CURRENT_STATE.md` 与本记录：同步真实边界和状态。

## 非目标

- 不改变事件名称、参数、同步顺序、触发时机或业务所有权。
- 不迁移任何 UI/领域模块调用者，不引入异步队列、优先级、一次性监听或通配事件。
- 不改变 Store 的状态、事务、历史、持久化、导入导出或错误提示。
- 不改变 schema、用户数据、布局、`gap/pos`、删除级联或引擎边界。
- 不引入 ES Module、构建工具或第三方事件库。

## 受影响数据与兼容夹具

- 事件监听器只存在于运行内存，不进入工作区、导出或历史快照。
- 现有工作区、未知字段、稳定 ID、正文、引用和手工布局数据均不变。
- 继续使用全部真实入口导入、往返、持久化历史与交互事务夹具回归。

## 事务与撤销边界

事件总线不拥有事务。`Store` 继续决定记录历史、修改状态、持久化和发出事件的先后顺序；R004 的历史内核契约保持不变。

## 验收步骤

1. 纯 Node 测试覆盖事件隔离、注册顺序、额外参数、重复注册/退订、退订幂等和异常隔离。
2. Store 继续只通过 `Store.on` / `Store.emit` 暴露兼容入口，业务事件触发点不移动。
3. 导入、数据往返、保存反馈、持久化历史及四组横纵交互事务真实入口测试全部通过。
4. 页面无新增 console/page error、加载错误、超时或非零退出码。
5. `audit-project.ps1 -Strict`、Harness 自测、`run-checks.ps1 -RequireUi` 与 `git diff --check` 全部通过。

## 失败与回滚方式

- 恢复 `store.js` 内部 listeners、`on` 与 `emit` 实现。
- 从产品和历史 smoke 脚本顺序中移除 `event-bus.js`，删除该文件与契约测试登记。
- 无需迁移或恢复用户数据，因为事件监听器不持久化且作品 schema 不变。

## Git 授权

默认只允许只读 Git 检查与本地文件修改；无 commit、push、branch 或其他 Git 写操作授权。

## 实际结果

1. 新增 `window.EventBus` 同步事件内核，只负责按事件注册、退订和分发；业务事件名称、参数与触发时机不进入内核。
2. `Store` 改用 `Events.create()`，并继续通过原有 `Store.on` / `Store.emit` 暴露兼容入口；所有业务事件触发点未移动。
3. 保持注册顺序、同步调用、附加参数透传、同一引用重复注册后一次退订全部移除，以及单个监听器异常记录后继续分发的既有行为。
4. 产品入口及 26 个历史 smoke 页在 Store 前显式装载事件内核；未修改旧 smoke 断言或新增复制式页面测试。
5. 新增五项纯 Node 契约测试；真实 Electron 完整验证为 16 PASS / 0 FAIL / 0 SKIP，页面无新增 console/page error。
6. Store 状态、事件名称、事务、历史、持久化、schema、用户数据和用户可见行为均未改变。

## 具体改动清单

| 文件/数据 | 修改位置 | 改前 | 改后 | 原因 |
|---|---|---|---|---|
| `js/event-bus.js` | 新文件 | 事件机制只存在于 Store | 可独立测试的同步事件内核 | 分离基础设施职责 |
| `js/store.js` | listeners、on、emit | 内部直接维护监听器字典 | 委托 `EventBus`，继续导出旧入口 | 兼容迁移 |
| `index.html` | 产品脚本顺序 | `edit-history → store` | `edit-history → event-bus → store` | 显式装配依赖 |
| `tests/event-bus-test.js` | 新文件 | 无事件机制契约测试 | 五项纯 Node 公开契约断言 | 快速验证事件边界 |
| `tests/beat-ripple-test.js` | Store 测试装载 | 未装载事件内核 | 先装载 Store 的三项显式依赖 | 对齐真实装配 |
| `tests/_smoke*.html` | 26 个历史参考页 | 未装载事件内核 | 机械补齐脚本顺序 | 避免历史参考页失效 |
| `run-checks.ps1`、`docs/TESTING.md` | 测试注册与说明 | 14 个 `*-test.js` | 登记第 15 个测试文件 | 统一验证入口 |
| `docs/ARCHITECTURE.md`、`docs/DECISIONS.md` | 当前结构与决定 | 事件总线属于 Store | 记录已落地事件内核边界 | 权威文档对齐 |
| `docs/changes/INDEX.md`、`docs/CURRENT_STATE.md`、本记录 | 台账和动态状态 | R005 活动中 | R005 完成并恢复空闲态 | 可审计交接 |

## 审查提示

- 最需要复核的行为：异常监听器之后的监听器仍执行；退订行为和同步顺序不变。
- 未改变但容易被误认为改变的内容：业务事件名称、触发点、参数和副作用仍属于 Store。

## 遗留 OPEN 项

- UI 与 application 层之间的事件契约仍未显式分类，不在本切片扩张。
