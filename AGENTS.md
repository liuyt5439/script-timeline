# 剧本时间轴：项目入口

## 产品使命

这是一个本地优先、供个人长期使用的复杂视觉小说创作辅助工作台。时间轴、资料库、大纲、正文、便签、标签和独立引擎共同服务于组织、关联、编辑、定位和保护创作材料；工具不评价文学质量。

底层重构的终点不是拆大文件或追求漂亮架构图，而是让局部功能容易理解、测试、增加、关闭和删除，同时长期保护作品数据与作者手工意图。整体重构通过可运行、可验证、可回滚的阶段和任务渐进迁移。

## 唯一权威链

- `docs/PROJECT.md`：产品为何存在、必须保留什么、长期核心理念和产品边界。
- `docs/ARCHITECTURE.md`：当前结构、目标职责、架构约束、阶段定义、阶段验收和重审条件。
- `docs/CURRENT_STATE.md`：唯一动态状态权威；当前项目级目标、当前阶段、活动任务、延后事项和最近验证只在这里声明。
- `docs/changes/NNN-*.md`：一项任务的具体施工合同、验收、结果和回滚；记录自身状态是权威。
- `docs/changes/INDEX.md`：记录导航和派生状态摘要，不创造当前任务或施工授权。
- 本文件：入口、读取顺序、永久红线、冲突与 Git 权限。
- `.agents/skills/script-timeline-maintainer/SKILL.md`：执行路由、按需加载、停止条件和工具入口，不复制长期规则。

历史对话、001–014、`docs/refactor/` 和候选/OPEN 项只提供依据。发现问题、编号顺序或历史“下一步”都不构成当前授权。

## 开始任何任务前

1. 使用 `$script-timeline-maintainer`。
2. 依次完整读取本文件、`docs/PROJECT.md`、`docs/ARCHITECTURE.md`、`docs/CURRENT_STATE.md`。
3. 若 `CURRENT_STATE.md` 的“当前活动任务”为“无”，停止施工；不得自行建立或晋升下一任务。若存在活动任务，读取对应记录和 `docs/changes/INDEX.md`。
4. 按任务读取数据、交互、测试、决策、相关代码、测试和兼容夹具；只读检查 Git 基线与既有工作树。
5. 运行 `.agents/skills/script-timeline-maintainer/scripts/audit-project.ps1`。修改前复述唯一目标、非目标、允许范围、数据影响、验收和 Git 权限；不一致时不施工。
6. 只有当前活动记录属于当前阶段、声明服务的核心理念且状态为 `IMPLEMENTABLE` 时，才可实施其授权范围。

## 永久安全红线

- 保护旧工作区、稳定 ID、正文、显式引用、未知字段和用户手工布局；错误不得静默回落并覆盖数据。
- 一次用户意图一次事务：预览不入历史，提交一次，取消零变化；导入、迁移、删除和破坏性操作必须可验证、可恢复。
- 自动布局不得静默覆盖手工端口、折点、标签偏移、`yOff`、轨道尺寸或其他明确布局意图。
- 横向和纵向影响必须检查；未决的产品语义、持久化、迁移、删除级联、ID/归属和引擎边界由用户裁决。
- 测试从真实入口或公开契约验证，不复制生产页面或算法制造预期。
- 不把 timeline、escape 或其他叙事问题强塞进万能画布；共享基础设施不等于共享领域语义。

## 规则有效期与停止条件

- 永久约束：产品边界、数据所有权、手工意图、恢复能力和 Git 权限。
- 架构约束：UI、领域计算、事务和持久化边界清晰，依赖方向与可测试性遵循 `docs/ARCHITECTURE.md`。
- 阶段约束：只由 `docs/ARCHITECTURE.md` 定义，并由 `docs/CURRENT_STATE.md` 选择；达到重审条件后才能调整。
- 任务约束：只来自当前 `IMPLEMENTABLE` 记录的范围、非目标、验收和回滚。
- OPEN、候选和延后项：不是施工授权。

权威文档冲突、活动任务与阶段不匹配、产品语义未决、无法证明数据可恢复、只能复制实现制造测试、需要触碰任务非目标，或观察到无法归属的并发变化时，停止覆盖操作并报告。完成 Harness 或某阶段不自动授权下一阶段。

同一 checkout 同时只允许一个写入主体；其他代理默认只读审查。多个写入主体必须使用独立 worktree，由主任务整合和验证。不为此建立锁服务或身份系统。

## Git 权限

默认只允许只读 Git 检查。commit、push、pull、fetch、add、checkout、switch、reset、restore、clean、stash、merge、rebase、tag 和分支操作都需要当前用户明确授权；历史授权不继承。

## 文档地图

- 权威工程文档：`docs/PROJECT.md`、`docs/ARCHITECTURE.md`、`docs/CURRENT_STATE.md`、`docs/DATA_CONTRACT.md`、`docs/INTERACTION_CONTRACTS.md`、`docs/TESTING.md`、`docs/DECISIONS.md`。
- 正式台账：`docs/changes/README.md`、`docs/changes/INDEX.md`；编号记录由索引递归导航。
- 用户文档：`docs/CHANGELOG.md`、`docs/使用说明.md`。
- Harness 使用与历史报告：`docs/HARNESS_USAGE.md`、`docs/HARNESS_012_REPAIR_REPORT.md`。
- 研究归档：`docs/时间轴工具调研笔记.md`、`docs/时间轴核心重构设计.md`。
- 历史重构诊断：`docs/refactor/README.md`；该 README 递归导航目录内证据，目录不是正式台账或当前权威。

新增、改名或删除 `docs/` 下文档时同步对应地图层；审计器递归检查根文档、正式台账和历史诊断目录。

## 结束任务时

- 仅当本轮存在活动记录或动态状态确有变化时，更新对应记录、`docs/changes/INDEX.md` 和 `docs/CURRENT_STATE.md`；只读任务与无状态变化的审查不得制造文档更新。
- 用户可见变化同步 `docs/CHANGELOG.md` 与工具内更新日志；用户操作变化同步 `docs/使用说明.md`；纯内部工程变化不重复改用户说明。
- 运行 `audit-project.ps1` 与同目录 `run-checks.ps1`，报告实际 PASS/FAIL/SKIP、修改文件、遗留问题、回滚和最终 Git 状态；只有 Harness、权威链、路由或阶段规则变化时才重做并报告冷启动验收。
- 只有本文件的入口规则、永久红线或文档地图变化时才更新本文件。
