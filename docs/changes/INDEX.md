# 改动记录索引

状态：DECIDED
最后核对：2026-09-10 / 基线内容提交 `933f37a`

| 编号 | 状态 | 标题 | 基线 | 结果/下一步 |
|---|---|---|---|---|
| [000](000-project-harness.md) | DONE | 项目级 Codex Harness | `18da56c` | 验收通过；内容提交 `a2e7d9f` 已推送到原私有仓库 |
| [001](001-baseline-and-data-safety.md) | DONE | 基线与数据安全准备 | `62b9068` | 整个工作区导入预检与失败不覆盖已验收；后续护栏另开记录 |
| [002](002-project-import-atomicity.md) | DONE | 项目与单文件导入失败原子性 | `62b9068` + 001 working tree | 项目级/旧单文件导入失败不追加、不切换、不改历史/存储 |
| [003](003-change-package-atomicity.md) | DONE | 修改包异常与保存失败原子性 | `62b9068` + 001–002 working tree | 中途异常/保存失败零部分修改；冲突规则不变 |
| [004](004-data-roundtrip-matrix.md) | DONE | 导入导出数据保真矩阵 | `62b9068` + 001–003 working tree | 四通道矩阵已验收；确认项目/文件根扩展字段缺口 |
| [005](005-root-extension-roundtrip.md) | DONE | 项目与文件根扩展字段往返 | `62b9068` + 001–004 working tree | 根扩展字段深拷贝往返；身份/归属不变 |
| [006](006-save-feedback.md) | DONE | 手动保存失败反馈 | `62b9068` + 001–005 working tree | 按钮/Ctrl+S 失败仅提示错误 |
| [007](007-persistence-history-baseline.md) | DONE | 保存重载与历史真实入口基线 | `62b9068` + 001–006 working tree | 三类历史与保存重载已由真实入口验收 |
| [008](008-beat-drag-transaction.md) | DONE | 时间点拖动事务与取消 | `62b9068` + 001–007 working tree | 横纵预览/单次提交/Escape 零变化已验收 |
| [009](009-beat-drag-noop.md) | DONE | 时间点无效拖动不入历史 | `62b9068` + 001–008 working tree | 原点/independent/零位移不预览、不入历史已验收 |
| [010](010-beat-group-drag-transaction.md) | DONE | 时间点分组平移事务 | `62b9068` + 001–009 working tree | 横纵预览/提交/Escape/零位移已验收 |
| [011](011-block-drag-transaction.md) | DONE | 事件块拖动事务与取消 | `62b9068` + 001–010 working tree | 横纵预览/提交/Escape/零位移/锚定恢复已验收 |
| [012](012-harness-script-and-rule-repair.md) | DONE | Harness 自检与验证脚本修复 | `62b9068` + 001–011 working tree | 审计脚本可在 PowerShell 5.1 运行（9 PASS/1 WARN）；验证脚本区分环境不可用与测试失败；自测 13 条全过 |
| [013](013-gap-pos-time-semantics.md) | OPEN | gap/pos 最终时间语义裁决 | `62b9068` + 001–012 working tree | 延后决策证据；Q1–Q10 不构成当前待办，裁决前不得改变持久化意义 |
| [014](014-harness-hardening.md) | DONE | Harness 精修（声明位、记录质量、文档地图、单一权威） | `62b9068` + 001–013 working tree | 审计器 16 PASS/0 WARN（`-Strict` 亦绿）；自测 21 条；规则收敛到 AGENTS.md |
| [015](015-harness-v2-rebuild.md) | DONE | Harness V2 重建 | `62b9068` + 001–014 working tree | 权威链、阶段/任务关系、历史定位、机器守卫与冷启动验收完成 |
| [016](016-harness-v2-acceptance-cleanup.md) | DONE | Harness V2 验收修正与基线提交 | `62b9068` + 001–015 working tree | 空闲态收尾与递归地图可达性已修正；12 组完整检查全过；基线提交 `933f37a` |

## 导航说明

- 状态列是对应记录状态的派生摘要；记录自身状态是权威。
- 当前项目级目标、阶段和活动任务只见 `docs/CURRENT_STATE.md`；本索引不声明“当前规划”，也不按编号推断下一任务。
- 000–016 是历史工程事实，不是自动续跑队列；013 明确延后。最近完成的 Harness 验收任务为 016。

新增、改名、改变状态或完成记录时必须同步本索引。索引只写定位和状态，具体内容以对应编号文件为准。
