# 如何在新 Codex 任务中使用项目 Harness

状态：DECIDED
负责范围：如何启动、只读检查和授权新的项目任务；不声明当前阶段或下一任务
最后核对：2026-09-10 / `62b9068` + 001–015 working tree
权威来源：入口示例；规则以 `AGENTS.md` 为准，动态状态以 `docs/CURRENT_STATE.md` 为准

## 最优方式

在 Codex 中选择或新建项目，项目目录必须是：

```text
D:\Codex\写作工具\剧本时间轴
```

不要从 `D:\Codex\写作工具` 上级目录创建普通空白任务；仓库根目录能让 Codex 最稳定地读取 `AGENTS.md` 和 `.agents/skills/`。

## 只读接手

```text
使用 $script-timeline-maintainer，只读读取项目 Harness，告诉我项目使命、底层重构终点、当前阶段、当前是否存在活动任务、明确非目标、受保护内容和可以开始的第一步。不要修改文件，不要从候选或历史记录创建任务。
```

## 明确调用 Skill

如果已经存在活动任务：

```text
使用 $script-timeline-maintainer，读取 PROJECT、ARCHITECTURE、CURRENT_STATE 和当前活动记录。只在记录属于当前阶段、服务核心理念且状态为 IMPLEMENTABLE 时实施；否则只报告缺口。未经我明确要求，不要 commit 或 push。
```

## 增加一个新功能

```text
使用 $script-timeline-maintainer。我想增加：［功能］。
先检查它与产品使命、当前阶段、数据、横纵布局、撤销和手工布局的联动。若本条请求明确授权建立任务，创建改动记录并给出最小边界；达到 IMPLEMENTABLE 且成为 CURRENT_STATE 的活动任务后再实现。不要顺手扩大范围，不要 commit 或 push。
```

## 修复问题

```text
使用 $script-timeline-maintainer。现象是：［复现步骤和结果］。
先诊断根因并检查当前阶段与活动任务；若本条请求明确包含修复授权且边界清楚，建立或更新对应记录后完成修复和验证。发现问题本身不构成授权。不要修改无关功能，不要 commit 或 push。
```

## 只讨论方案

```text
使用 $script-timeline-maintainer。这个任务只讨论和更新工程方案，不修改产品代码：［问题］。
```

## 是否需要附文件

通常不需要。仓库已经包含 Harness、Skill、当前状态和工程记录。只有新的截图/录屏、仓库外工作区 JSON、外部剧本素材、其他任务里的新决定或特定旧版本文件需要另附。

仓库外研究归档和 `docs/refactor/` 只在追溯设计理由或解决具体冲突时使用，不是当前状态或施工授权来源。

## 正常接手的标志

开始修改前，新任务应主动说明产品核心、架构终点、当前阶段、活动任务、HEAD/工作树、本轮边界、测试、回滚和 Git 权限。活动任务为“无”时，它应停止施工而不是自动创建下一编号。若它从 001–014、013、`docs/refactor/`、文件大小或候选方向推断开工，准备改变 gap/schema 或自行提交，应立即叫停并重新使用 `$script-timeline-maintainer`。
