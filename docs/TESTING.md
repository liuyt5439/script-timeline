# 测试与验证

状态：DECIDED
负责范围：测试入口、夹具和失败判据
最后核对：2026-09-10 / `62b9068` + 001–015 working tree

## 当前逻辑测试

```powershell
node tests/beat-ripple-test.js
node tests/flow-routing-test.js
node tests/yoff-collision-test.js
node tests/escape-engine-test.js
```

也可运行 `.agents/skills/script-timeline-maintainer/scripts/run-checks.ps1`：先跑全部 Node 逻辑测试，再用探针判断 Electron 真实入口是否可用；探针失败时 UI 组记为 `SKIP` 并打印原因（`-RequireUi` 让 `SKIP` 视为失败，`-SkipUi` 跳过 UI 组）。`electron --version` 不能作为探测信号——它在受限沙箱下仍返回 0。

只读基线审计使用 `.agents/skills/script-timeline-maintainer/scripts/audit-project.ps1`；`-Strict` 让 `WARN` 也返回非零退出码。

Harness 脚本自身的回归使用 `.agents/skills/script-timeline-maintainer/scripts/test-audit-project.ps1`：它在系统临时目录构造夹具仓库，验证既有账本、文档、注册、版本、ASCII 和 `audit-ack` 守卫，以及 Harness V2 的阶段存在性、活动任务存在/为空、阶段匹配、核心理念、延后不可激活、INDEX 不得声明当前计划、唯一动态权威、递归文档地图和顶层文档子树可达性。2026-09-10 基线为 36 条断言。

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

## 长期规则

- UI 测试从真实 `index.html` 入口驱动，逐步淘汰复制页面式 smoke。
- 固定夹具不能由被测实现生成预期。
- 断言行为、DOM、存储或纯函数契约；`PASS` 文本不是成功判据。
- 检查退出码、console error、page error 和超时。
- 数据兼容验证稳定 ID、正文、引用、手工布局和未知字段。
- 横纵受影响时使用同一夹具验证两种方向。
- Harness 测试把结构事实与语义判断分开：脚本守卫阶段/任务/台账/地图，冷启动人工复核是否正确理解产品和授权。

README 中“重新生成 `_smoke*.html` 并搜索 PASS”的内容描述的是现有遗留流程。本文件是重构期测试策略的权威来源：旧 smoke 暂时保留作回归参考，但不得继续复制为新测试的主要方式。

待建立：v1、早期 v2、当前真实工作区脱敏副本、escape、手工布局和未知/异常字段夹具。
