# 000：项目级 Codex Harness

状态：DONE
类型：HARNESS
所属阶段：Harness V1 建立
服务的核心理念：让接手者不依赖历史对话即可保护数据、遵守边界并持续维护个人创作工具。
最后核对：2026-09-06 / working tree

## 用户任务

把臃肿的单一重构总纲拆成 Codex 原生的仓库级 Harness，使新任务能自动理解产品核心、工程边界、当前状态、下一步和文档维护方式。

## 修改范围

- 仓库 `AGENTS.md`；
- `.agents/skills/script-timeline-maintainer/`；
- `docs/` 下的工程文档与改动记录；
- 仓库外的简短入口和研究归档。

## 非目标

不修改产品代码、数据格式、UI、测试实现或 Git 历史。

## 实际结果

- 创建可自动发现的 Repo Skill，以及按任务加载的参考、模板和脚本；
- 建立产品、状态、架构、数据、交互、测试、决策和改动记录；
- 原长总纲保留为研究归档，新的 `重构方案.md` 只作入口；
- Skill Creator `quick_validate.py` 在 UTF-8 模式下验证通过；
- `audit-project.ps1` 正确识别仓库、版本、文件和文档；
- `run-checks.ps1` 实际运行四组 Node 测试并全部通过。

## 具体改动清单

| 文件/数据 | 修改内容 | 回滚方式 |
|---|---|---|
| `AGENTS.md` | 从旧维护说明改为简短 Harness 入口、文档路由、安全规则和 gap 现状说明 | 恢复旧文件版本 |
| `.agents/skills/script-timeline-maintainer/SKILL.md` | 新增项目维护工作流、路由和停止条件 | 删除该 Skill 目录 |
| `agents/openai.yaml` | 新增技能显示名、描述和默认提示 | 随 Skill 删除 |
| `references/*.md` | 新增任务、验证和文档维护的按需参考 | 随 Skill 删除 |
| `assets/change-record-template.md` | 新增改动记录模板 | 随 Skill 删除 |
| `scripts/audit-project.ps1` | 新增只读项目基线审计 | 随 Skill 删除 |
| `scripts/run-checks.ps1` | 新增四组 Node 检查统一入口 | 随 Skill 删除 |
| `docs/PROJECT.md` | 新增产品核心与非目标 | 删除新增文件 |
| `docs/CURRENT_STATE.md` | 新增当前版本、风险和下一步 | 删除新增文件 |
| `docs/ARCHITECTURE.md` | 新增渐进式职责边界 | 删除新增文件 |
| `docs/DATA_CONTRACT.md` | 新增数据安全契约和 OPEN 项 | 删除新增文件 |
| `docs/INTERACTION_CONTRACTS.md` | 新增现版本交互契约和 OPEN 项 | 删除新增文件 |
| `docs/TESTING.md` | 新增测试基线和长期规则 | 删除新增文件 |
| `docs/DECISIONS.md` | 新增四条重要决定 | 删除新增文件 |
| `docs/HARNESS_USAGE.md` | 新增面向用户的新任务启动与提示词说明 | 删除新增文件 |
| `docs/changes/*` | 新增统一改动索引与记录 | 删除新增目录 |
| 仓库外 `重构方案.md` | 收缩为 Harness 入口 | 用研究归档恢复或保留短入口 |
| 仓库外 `重构方案-研究归档.md` | 保存原 85 KB 总纲 | 不删除；需要时改名恢复 |

## 审查提示

- 本轮只有说明、Skill 和脚本，没有修改产品代码或工作区数据。
- 最应复核：新任务是否自动发现 Skill；文档路由是否足够清楚；脚本默认仓库路径是否稳定。

## 偏差

Skill 初始化器因最初的中文 UI 短描述不足 25 字而只生成了骨架；后续手工补齐有效的 `openai.yaml`，最终短描述为 26 字并通过结构检查。

## 回滚方式

删除新增 `.agents/` 和工程文档，恢复旧 `AGENTS.md`；产品代码和数据未变化。

## 前向接手测试

- 无历史上下文的只读代理成功理解产品核心、当前版本、主要风险、gap 边界和 Git 禁令；
- 它正确运行审计和四组 Node 测试，没有修改文件；
- 测试期间恰逢 `implementation → changes` 并发迁移，暴露出路径原子更新和审计覆盖不足；相关旧路径已清除，审计脚本已增强；
- 冷启动代理未获得旧对话或 Skill 名称，仍通过仓库 `AGENTS.md` 和标准 `.agents/skills` 位置发现并使用了 Skill；“仅凭仓库成功接手”验收通过。
- 平台是否会在完全不读取 `AGENTS.md` 时预加载 Repo Skill 不属于本项目保证；实际使用应从仓库项目启动。

## 遗留 OPEN 项

- `001-baseline-and-data-safety.md` 仍为 OPEN。

## Git 授权

用户已明确授权将本次 Harness 提交并推送到原仓库。已核实远端 `liuyt5439/script-timeline` 为 `PRIVATE`，默认分支为 `main`。Harness 内容提交为 `a2e7d9f`，已成功推送。

发布策略：保留 `18da56c` 作为重构前代码基线，不删除、不重写历史；本记录所列 Harness 和工程文档作为独立提交叠加其上。不另建仓库，不包含产品代码改动，也不自动授权后续 001 重构提交。
