# 001：基线与数据安全准备

状态：DONE
类型：DATA
所属阶段：Harness V1 数据安全基线
服务的核心理念：数据安全高于架构整洁，导入失败不得覆盖既有作品。
最后核对：2026-09-06 / working tree

## 用户任务

为系统性整改建立可验证基线和数据安全护栏，不改变现有产品语义。本记录的第一个垂直切片仅处理“整个工作区 JSON 导入的预检与失败不覆盖”。

## 现状与复现

- 原始基线：Git `62b9068`，工作树在调查开始时干净；`package.json` 版本 1.3.1；原生 HTML/CSS/JavaScript + Electron 31；工作区存储键为 `script-timeline-workspace-v2`。
- 现有四组 Node 逻辑测试均通过：beat/ripple、flow routing、yOff collision、escape engine。
- 真实用户路径：顶栏“导入” → “导入工作区（替换全部项目）” → 选 JSON → 确认 → `Store.importWorkspaceJSON`；项目、修改包导入是不同路径，不纳入本切片。
- 当前 `importWorkspaceJSON` 只做 `JSON.parse` 和 `Array.isArray(ws.projects)`，随后立即 `setWorkspace`，最后 `flushSave`。
- 复现 A：`{"projects":[]}` 被 `normalizeWorkspace` 自动补成空白项目后视为成功，会替换现有工作区。
- 复现 B：候选工作区已进入内存后才持久化；若 `localStorage.setItem` 抛错，`flushSave` 返回 false，但导入函数仍返回成功，内存已被候选覆盖。
- 现有 `_smoke*.html` 是历史页面副本，只作遗留回归参考；新测试不得继续复制页面。

## legacy-observed 与 legacy-required

### legacy-observed

- 空 `projects` 数组在 normalize 时自动生成一个空白项目。
- 项目没有文件时自动生成一个空白文件。
- 缺失或失效的活动项目/文件 ID 自动回落到第一项。
- timeline 文件 normalize 会补默认字段、稳定化 beat/gap，并保留对象上未触及的未知字段。
- 工作区替换会清空 undo/redo、重置当前选择上下文和修改包会话基线。

### legacy-required

- 对已经成功导入的旧工作区，继续允许缺省可推导字段、失效活动 ID 与项目内空文件列表按既有规则规范化。
- 成功导入后仍替换整个工作区、打开规范化后的活动文件、重置 undo/redo 与会话基线。
- 旧工作区中的稳定 ID、正文、显式引用、手工布局和未知字段不得因本切片新增的预检而丢失。
- `gap` 仍是持久化的抽象节拍间隔，`pos` 仍为派生值。

以下仅是观察到的缺陷，不是兼容要求：接受零项目工作区；保存失败仍报告成功；失败后改变内存、历史或持久数据。

## 本次决定

增加纯预检阶段，在任何应用动作前完成 parse、核心包络验证、隔离副本上的既有 normalize、规范化结果验证和可序列化检查。只有预检全部通过且候选内容成功写入工作区存储键后，才把候选切换为当前内存工作区。

本切片不新增 schema 版本规则，不严格封闭扩展字段，不改变已有 normalize 白名单，也不改变用户确认步骤。

## 修改范围

- `js/store.js`：增加工作区导入候选的预检/验证；调整工作区导入的提交顺序和错误传播。
- `tests/fixtures/workspace-*.json`：固定的当前兼容、未知字段和无效工作区夹具；夹具不得由生产实现生成。
- `tests/index-entry-import-test.js`（及必要的最小 Electron 驱动辅助文件）：加载仓库真实 `index.html`，验证成功与失败路径。
- `.agents/skills/script-timeline-maintainer/scripts/run-checks.ps1`：纳入新的真实入口测试。
- `docs/TESTING.md`、本记录、`docs/changes/INDEX.md`、`docs/CURRENT_STATE.md`：登记真实入口与实际验证结果。

## 非目标

- 不改变 beat/gap、横纵布局、Store/UI/引擎/修改包架构。
- 不处理项目文件导入、修改包导入、启动时损坏 localStorage 的恢复。
- 不实现导入前用户可见快照/备份、未知字段的全通道往返整改或真实工作区迁移。
- 不换栈、不复制 `index.html`、不引入新测试框架、不删除旧 smoke。
- 不 commit、push、切换分支或执行其他 Git 写操作。

## 受影响数据与兼容夹具

- `workspace-current-valid.json`：最小当前工作区，含固定项目/文件/beat/正文/引用/手工布局字段。
- `workspace-current-unknown-fields.json`：在工作区、项目、文件、beat、block 等层级放置未知字段，验证预检不会主动剥离。
- `workspace-invalid-empty-projects.json`：零项目，必须在应用前拒绝。
- `workspace-invalid-project-shape.json`：项目或文件核心容器类型错误，必须在应用前拒绝。
- 测试使用独立临时 Electron 用户数据目录，不读取或写入真实用户工作区。

## 允许的规范化变化

本切片沿用现有 normalize 行为，白名单仅包括：

- 缺失的工作区 `meta`；
- 项目缺失的 `id/name/color/folders/files/library/outline` 默认值；
- 项目内空 `files` 自动加入空白文件；
- 缺失或失效的 `activeProjectId/activeFileId` 回落到第一项；
- timeline/escape、资料库和大纲现有 normalize 已明确补充或派生的字段；
- beat 的既有 gap/pos 规范化。

不得把零项目工作区规范化成可导入内容；不得删除未知字段。本白名单只描述既有行为，不授权未来扩大。

## 事务与撤销边界

- 预检阶段只处理解析出的隔离副本，不触碰 `Store.state`、undo/redo、会话基线或 localStorage。
- 提交阶段先把已完整预检且可序列化的候选写入 `script-timeline-workspace-v2`；写入失败则抛错且不切换内存。
- 持久化成功后一次切换内存工作区；成功导入仍按既有规则清空 undo/redo 并重置会话基线。
- 失败导入不产生历史记录；原工作区内容、当前文件、`canUndo/canRedo` 和持久存档逐字节保持应用前状态。

## 横纵要求

导入不改变横纵交互语义。兼容夹具含手工布局字段；真实入口测试至少证明失败路径不会改写这些字段。完整横纵等价回归留给布局切片。

## 手工意图保护

稳定 ID、正文、refs、laneH/laneW/timeScale、block yOff、link 手工端口/折点/标签偏移及未知字段均不得被预检主动剥离。成功导入的既有 normalize 行为之外不增加布局修正。

## 验收步骤

1. 运行修改前已有四组 Node 检查，确认基线全绿。
2. 新测试以 Electron 加载仓库根目录真实 `index.html`，不得生成页面副本。
3. 在独立临时用户数据目录中写入固定原工作区，建立可辨识 undo/redo 状态，并从 UI 对应的 Store 入口导入无效夹具。
4. 分别验证 JSON 解析失败、零项目、核心容器类型错误、模拟 localStorage 写入失败：均抛出/显示失败；工作区导出、活动文件、undo/redo 和存储键原始文本不变。
5. 导入有效夹具并验证成功替换、持久内容等于候选规范化结果、活动文件正确、历史清空；未知字段仍存在。
6. 检查 console error、page error、超时和进程退出码；运行 `scripts/run-checks.ps1` 汇总全部检查。

## 失败与回滚方式

- 代码回滚：恢复 `js/store.js` 的导入函数和新增私有辅助函数；不需要数据迁移。
- 测试回滚：移除新增真实入口驱动和固定夹具，并从 `run-checks.ps1` 删除对应项。
- 文档回滚：把本记录恢复为 OPEN，并同步索引和当前状态。
- 实施只使用临时 Electron 用户数据目录；失败时删除该临时目录即可，不触碰真实 localStorage。

## 实际结果

- 工作区导入现在先解析并校验原始核心包络，再在深拷贝上执行既有 normalize，随后验证规范化结果和可序列化性。
- 零项目、显式错误的 `files` 容器、JSON 解析错误在触碰状态前被拒绝；缺失 `files` 仍按 legacy-required 自动补空白文件。
- 候选序列化内容先写入工作区存储键；写入失败会抛错，内存工作区、活动文件、undo/redo 和原存储文本保持不变。
- 成功导入仍替换整个工作区并清空历史；固定夹具验证稳定 ID、正文、引用、手工布局和多层未知字段保留。
- 新增 Electron 真实入口测试，直接加载仓库根 `index.html`，使用独立临时 userData 目录，检查 console/page error、20 秒超时和进程退出码。
- 完整 `run-checks.ps1` 于 2026-09-06 通过：四组既有 Node 测试与真实入口导入测试全部成功。
- 验证过程中发现并修正测试自身的失败退出码与 userData 隔离问题。隔离前测试只触及通用 Electron 开发目录；只读时间戳确认正式“剧本时间轴”应用目录未变化。通用开发目录可能残留固定测试夹具，未擅自删除。

## 具体改动清单

| 文件/数据 | 修改位置 | 改前 | 改后 | 原因 |
|---|---|---|---|---|
| `js/store.js` | 工作区导入 | 解析后立即替换内存，再尝试保存 | 隔离预检、先持久化、后切换内存，失败抛错 | 防止失败覆盖 |
| `tests/fixtures/workspace-*.json` | 固定兼容/异常数据 | 无 | 有效、未知字段、零项目、错误容器四类夹具 | 固定预期与兼容边界 |
| `tests/index-entry-import-test.js` | 真实入口回归 | 无 | Electron 直接加载 `index.html`，隔离 userData 并校验事务 | 替代页面副本式新测试 |
| `scripts/run-checks.ps1` | 汇总检查 | 四组 Node 测试 | 增加真实入口 Electron 测试及退出码判定 | 单一验证入口 |
| `docs/TESTING.md` | 当前测试入口 | 仅登记逻辑测试 | 登记真实入口导入回归及覆盖范围 | 保持权威文档同步 |
| `docs/changes/001-baseline-and-data-safety.md`、`INDEX.md`、`CURRENT_STATE.md` | 合同与交接 | OPEN/规划 | IMPLEMENTABLE 后实施并登记 DONE | 可审查、可回滚 |

## 审查提示

- 最需要复核的行为：存储写入失败是否确实发生在内存切换之前；预检是否仅作用于隔离副本。
- 未改变但容易被误认为改变的内容：项目内空文件仍允许 normalize；成功导入仍清空历史；用户确认步骤不变。

## 遗留 OPEN 项

- 导入前可恢复快照/备份的保存位置、时机和数量。
- 项目文件与修改包导入的同等级原子性。
- 未知字段在全部导入、编辑、导出通道中的往返保证。
- 启动时损坏 localStorage 的恢复与用户提示。
- 更完整的 v1、早期 v2、escape 和真实工作区脱敏兼容夹具。

## Git 授权

允许修改本地文件并运行测试；无 commit/push、切换分支或其他 Git 写操作权限。
