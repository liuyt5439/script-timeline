# R019：时间点与分组编辑命令

状态：DONE
类型：ARCHITECTURE
所属阶段：架构边界渐进迁移
服务的核心理念：UI 表达编辑意图，领域计算可直接测试，application 统一一次提交；保护既有时间与锚定语义。
最后核对：2026-09-17 / 504796a + R001–R018 working tree

## 用户任务

先前用户要求只规划。本轮用户明确要求“继续进行一个切片”，据此启动已规划的 R019，完成后停止，不启动 R020/R021。

## 现状与复现

TimelineQueries 已只读抽取，Store 仍拥有 gap/pos 更新、moveBeat、ripple、均分、比例分配和分组变换；timeline.js 以 Store.mutate 回调拼装命令。算法与一次提交边界尚未对 UI 明确。

## 本次决定

R015–R018 基线完整复验为 29 PASS / 0 FAIL / 0 SKIP，严格审计 21 PASS / 0 WARN / 0 FAIL。形成无 DOM/存储的 TimelineEditModel 时间点与分组变换边界，通过 TimelineEditCommands 完成参数验证、隔离候选计算、既有事件块重同步与一次事务。旧 Store 写入口保留适配；迁移时间点拖动、分组平移以及均分/比例/间距/拉伸真实入口。

不增加事务体系；命令注入 Store.mutate 与 resyncBlocks，继续沿用 R007/R017 的失败恢复。无效输入和候选 gap/pos 无变化时不提交、不重同步、不清空 redo。

## 修改范围

js/store.js 时间点/分组算法适配，js/timeline.js 对应手势与菜单，新增 js/timeline-edit-model.js 与 js/timeline-edit-commands.js；index.html 与全部既有 smoke 装配、tests/beat-ripple-test.js 依赖；新增直接模型/命令契约与真实菜单测试及检查登记；docs/ARCHITECTURE.md、TESTING.md 与本记录、INDEX、CURRENT_STATE。

无实际变换及锁定分组的菜单操作不再制造历史，原点/最小间距处的分组拖动结束恢复真实色带位置；对应用户可见变化同步 docs/CHANGELOG.md 与 js/app.js 内置日志。菜单名称、操作方式与数值解析保持不变，无需改使用说明。

## 非目标

不改变 gap 为真值、pos 为派生值、ripple/linked/independent、锁定分组及现有尺寸/时间比例规则；不加入世界真实时间或日历改造；不迁移事件块范围写模型、实体删除级联、项目 CRUD、schema 或真实作品。

## 验收步骤

1. 启动前记录原算法对固定输入的允许字段变化及对象身份；使用独立固定期望，不从被测算法生成预期。
2. 直接契约覆盖三模式、原点/不可穿越、MIN_GAP、均分/权重、组平移/拉伸/锁定与无效输入。
3. 真实拖动/菜单入口通过命令提交，预览零作品写入、提交一次、取消/回原位零历史；undo/redo 和锚定事件可逆。
4. 同一矩阵检查横纵，以及 ID、正文、引用、未知字段、端口、折点、yOff 和轨道尺寸不被改写。
5. 严格审计、RequireUi 全部回归与差异检查通过；独立回滚仅恢复本切片前文件。

## 失败与回滚方式

实施前保存当时文件副本与清单；恢复 Store 算法及 UI 原调用、移除新增装配/测试登记并恢复本记录文档。不得使用 504796a 整体覆盖已完成安全修复；不回滚真实存档或进行数据迁移。

实际入口：`.maintenance-backups/2026-09-17/R019/rollback.ps1`。`-VerifyOnly` 只验证完整计划；实际恢复前检查原副本与当前文件 SHA256，存在后续改动则拒绝覆盖。恢复 38 个切片前文件，移除 5 个新增生产/测试文件，保留所有 R001–R018 修改与真实存档。不使用 Git 写操作；在 Codex 的受限环境执行恢复检查入口时，.agents 文件写入需要沙箱外权限。

## Git 授权

本轮授权本地实施一个切片；Git 写权限独立，当前无 commit/push/分支或其他 Git 写授权。

## 中等切片检查

- 完整边界：时间点/分组变换及 application 提交命令。
- 真实调用者：时间点拖动、分组平移与已有菜单。
- 直接契约：独立领域变换与一次提交命令。
- 兼容回归：原 Store API、固定 ripple 数据与真实横纵手势。
- 独立回滚：本切片生产调用/装配/测试副本。
- 合并原因：组变换、间距和均分共享同一 gap/pos 写模型与锚定重同步；事件块范围、删除和时间语义另立边界。

## 启动门槛与停止条件

本轮启动依据为用户“继续进行一个切片”，活动任务同步登记为 R019，代码调用图与范围已核对。需要改变时间语义、持久字段含义或发现无法独立证明重同步时停止并裁决。

## 数据、事务、横纵与手工意图

只允许既有算法重写 beat.pos/gap 及既有 resyncBlocks 维护的锚定字段。保留原 beat/组对象身份与集合顺序，不改正文、refs、未知字段、端口、折点、标签偏移、yOff、轨道尺寸。模型原低层返回契约保留；新命令拒绝非有限数字、无效模式/区间/权重，权重 MIN_GAP 截断与组拉伸带动后续点继续按旧算法，不修改产品语义。复合节点设置及插入/删除仍用旧低层入口，避免嵌套事务。横纵使用同一真实入口矩阵。

## 修改前备份

`.maintenance-backups/2026-09-17/R019/manifest.json` 保存逐文件 SHA256 与原文件副本，包括既有未提交的 R001–R018 修改。新增文件单独列入最终清单；不覆盖真实存档。

## 遗留 OPEN 项

若实际调用图显示整组算法无法一次可靠验证，应按独立行为/回滚边界缩小合同；不拆成没有真实调用者的工具微改。

本轮未新增范围内阻塞项。复合节点设置、插入/删除、事件块移动继续使用兼容低层入口，其他手势 blur、资料检索矩阵、真实长期作品性能等既有延后事项保持原状态；R020/R021 未启动。

## 实际结果

- 修改前严格审计 21 PASS / 0 WARN / 0 FAIL；原完整 RequireUi 29 PASS / 0 FAIL / 0 SKIP。首次沙箱执行仅 18 PASS / 0 FAIL / 11 SKIP，Electron 探针失败；随后沙箱外真实复验全部通过，未把 SKIP 当成功。
- 同一 29 项固定期望先对抽取前 Store 执行，再分别对独立模型与抽取后 Store 适配执行，全部通过。原 API 返回值、顺序、对象身份和 MIN_GAP/比例规则保留；组拉伸不宣称组外 pos 不动。
- 新命令七组直接契约覆盖八个公开命令、隔离计算、一次事务/锚定重同步、无效/溢出/零变化与 redo、锁定、失败恢复和活动文件切换。
- 新真实入口 22 项横纵案例及自动保存/reload 通过；既有 ripple/分组预览/取消/回原位、块拖动/缩放、轨道尺寸、导入/加载保护、数据往返与编辑失败回归全部通过。
- 实施态严格审计 23 PASS / 0 WARN / 0 FAIL；结束空活动态严格审计 21 PASS / 0 WARN / 0 FAIL。完整 `run-checks.ps1 -RequireUi` 为 32 PASS / 0 FAIL / 0 SKIP，Harness 自测 47 条断言通过。日志保存于备份目录 checks-after.txt 与 audit-final.txt。
- 独立回滚验证在系统临时目录复制本切片 43 个源文件并实际执行回滚，38 个原文件 SHA256 精确恢复、5 个新增文件全部移除；模拟后续修改时拒绝回滚，所有当前文件哈希保持不变。实际工作区未执行回滚。回滚与验证脚本兼容 Windows PowerShell 5.1，真实 checkout 的 -VerifyOnly 通过。
- 27 个 HTML 入口逐文件验证仅增加两条依赖装配；git diff --check 通过。未改入口规则、永久红线、权威链、阶段或 Harness 守卫，不要求冷启动语义复验。
- 完成后 CURRENT_STATE 恢复活动任务“无”，R020/R021 保持 OPEN。Git 为 main / 504796a，本地未提交；本轮未执行 Git 写操作。

## 具体改动清单

| 文件/数据 | 修改位置 | 改前 | 改后 | 原因 |
|---|---|---|---|---|
| js/timeline-edit-model.js（新增） | 11 项模型/派生接口与 MIN_GAP | 算法内联 Store | 显式 beats/groups 输入，无 DOM/存储/事务 | 建立可直接验证的领域写边界 |
| js/timeline-edit-commands.js（新增） | 八类变换命令 | UI 拼装 Store.mutate | 参数检查、隔离候选、只应用 pos/gap、一次重同步/事务 | 统一 application 提交责任 |
| js/store.js | 依赖、gap/pos 模型适配及 timelineEdits 装配/导出 | 内联算法 | 原低层接口/返回值保留，算法委托模型 | 兼容复合事务和旧调用者 |
| js/timeline.js | 拖动、均分、比例、间距、拉伸 | UI 回调调用低层算法 | 真实入口调用命令，无变化色带结束重绘 | 移除 UI 事务拼装 |
| index.html、tests/_smoke*.html（26 个） | Store 之前 | 缺少新依赖 | 增加模型/命令两条装配 | 所有真实/历史入口一致 |
| tests/beat-ripple-test.js | VM 装配 | 旧依赖 | 添加模型/命令装配，不改原断言 | 原低层兼容回归 |
| tests/timeline-edit-model-test.js（新增） | 固定期望与 --legacy | 无 | 独立模型/旧入口共用固定输入期望 | 算法基线与兼容证明 |
| tests/timeline-edit-commands-test.js（新增） | 八命令公开契约 | 无 | 一次提交、无副作用、失败/redo 与数据保护 | application 直接契约 |
| tests/timeline-edit-entry-test.js（新增） | 真实菜单/工具栏/linked 拖动/保存 | 无 | 同一横纵矩阵 22 项与重载 | 真实生产入口验收 |
| .agents/skills/script-timeline-maintainer/scripts/run-checks.ps1 | 检查列表 | 29 组 | 登记三组新测试，共 32 组 | 正式检查可复现 |
| docs/ARCHITECTURE.md、docs/TESTING.md | 当前职责与测试入口 | 截至 R018 | 登记模型/命令职责和真实证据 | 保持架构事实与验证一致 |
| docs/CHANGELOG.md、js/app.js | 文档与内置日志 | 无本轮记录 | 无变化/锁定变换不制造历史、无效色带恢复 | 同步用户可见变化 |
| 本记录、docs/changes/INDEX.md、docs/CURRENT_STATE.md | 合同、派生索引与动态调度 | OPEN / 无活动 | 本轮 IMPLEMENTABLE → DONE → 无活动 | 明确单切片授权与结束边界 |
| .maintenance-backups/2026-09-17/R019/ | 副本、SHA256、日志、回滚 | 无 | 切片前原文件、切片后清单与拒绝覆盖守卫 | 独立回滚，不覆盖旧修复或存档 |

## 审查提示

最需复核：新命令隔离候选与提交责任、零变换保留 redo、原算法返回值与旧复合事务的兼容、全部页面装配顺序。数值解析、低层 MIN_GAP 截断、linked 原点算法和组拉伸后续点行为保持原样；新命令只拒绝无效/溢出结果，不重写时间语义。
