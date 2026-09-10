# Harness 修复报告（012）

状态：交付报告（非权威文档）
最后核对：2026-09-09 / `62b9068` + 001–012 working tree
对应改动记录：`docs/changes/012-harness-script-and-rule-repair.md`
权威文档未变：产品、数据、交互、架构契约均未修改

---

## 一句话结论

修复前，这套 Harness 唯一的机器守卫（`audit-project.ps1`）在 Windows PowerShell 5.1 下**必然崩溃**，验证脚本（`run-checks.ps1`）**无法区分"环境跑不了"和"测试失败"**；本轮把两者重写为可运行、可自证、可区分环境的确定性脚本，并新增了审计器自己的回归测试（13 条断言）。产品代码、测试断言、011 记录一行未动。

---

## 1. 为什么改：问题清单与实测证据

| # | 问题 | 实测证据 | 影响 |
|---|---|---|---|
| P0-1 | 审计脚本在本机无法运行 | 修复前 exit 1：`ConvertFrom-Json : Invalid object passed in`（第 8 行）+ 第 31 行 `rg` 未安装抛 `CommandNotFoundException` | Harness 唯一守卫从未真正跑完 |
| P0-2 | 无账本一致性校验 | 脚本只校验"当前规划"指向的记录文件存在；2026-09-09 曾真实出现 011 已实施但索引未登记、测试未注册 | 文档层事实源会静默漂移 |
| P0-3 | 用户可见文档规则只活在按需 reference | `AGENTS.md` 结束清单未点名 `CHANGELOG.md`/`使用说明.md`；两者最后更新停在 2026-08-15，而 006（保存失败提示，用户可见）完成于 2026-09-06 | 只读入口的 agent 会漏更新用户文档 |
| P1-4 | 版本号无唯一事实源 | `package.json` 1.3.1 / `CHANGELOG.md` v1.5.0 / git `18da56c` v1.5.0 / dist exe 1.3.1 | 无法判断"当前版本" |
| P1-5 | 验证无法区分环境限制与回归 | 受限沙箱下 Electron 以 `platform_channel.cc` FATAL 崩溃，旧脚本表现为"失败" | 改事务语义时可能把环境问题当回归，或反之 |

P0-1 的根因分两半，都已定位并验证：

1. `Get-Content -Raw` 读取 UTF-8 **无 BOM** 的 `package.json`，PS 5.1 按系统 ANSI(GBK) 解码，中文引号被吞 → JSON 不可解析。加 `-Encoding UTF8` 后立即解析成功（`version=1.3.1`）。同一问题也命中第 20 行读 `INDEX.md` 的中文正则 `当前规划：`。
2. 本机只有 Windows PowerShell 5.1（无 pwsh 7），且未安装 `rg`。

---

## 2. 改了什么、为什么、改在哪里

### 2.1 `audit-project.ps1`（重写，326 行）

位置：`.agents/skills/script-timeline-maintainer/scripts/audit-project.ps1`

| 段落 | 改动 | 为什么 |
|---|---|---|
| 文件头 | 说明脚本为何纯 ASCII、为何必须显式 UTF-8 | 防止后来者"顺手"加中文字面量，重现本机崩溃 |
| `Read-Text` | 统一 `-Encoding UTF8` 读文件 | 修 P0-1 的编码根因 |
| 中文锚点 | 改为 `\uXXXX` 正则转义（`状态：`、`当前规划：`） | 脚本正文保持 ASCII，不依赖 BOM |
| git 基线 | 调用 `git` 时临时放宽 `$ErrorActionPreference` | PS 5.1 把重定向的原生 stderr 转成 ErrorRecord，`Stop` 策略下会终止整个审计 |
| 版本事实源 | 比对 `package.json` 与 `CHANGELOG.md` 顶部版本 | 修 P1-4 的**检测**（决定权留给用户） |
| 账本一致性 | 记录是否登记 / 索引链接是否可解析 / 索引状态与记录内状态是否一致 / 当前规划是否唯一 | 修 P0-2 |
| 模板检查 | `change-record-template.md` 存在性 | 原先只在脚本末尾硬抛 |
| legacy 路径 | `Get-ChildItem` + `Select-String` 替代 `rg` | 去掉外部工具依赖 |
| 测试注册 | `tests/*-test.js` 是否都在 `run-checks.ps1` 中被引用 | 修 P0-2 的另一半（011 曾漏注册） |
| 汇总 | 收集式 `[PASS]/[WARN]/[FAIL]` + 计数 + `-Strict` | 一个坏文件不再遮住其余检查 |

分级原则：`FAIL` 只表示**审计本身不可信**（文件缺失、JSON 不可解析、索引链接断裂、legacy 残留）；事实漂移一律 `WARN`，需要人工裁决时用 `-Strict` 收紧。

### 2.2 `run-checks.ps1`（重写，193 行）

位置：`.agents/skills/script-timeline-maintainer/scripts/run-checks.ps1`

| 段落 | 改动 | 为什么 |
|---|---|---|
| Node 组 | 4 个逻辑测试照旧执行，结果收集 | 保持原有覆盖 |
| UI 探针 | 临时目录内用 Electron 真实打开 `about:blank` | 修 P1-5；**不能用 `electron --version`**，实测它在受限沙箱下仍返回 0 |
| UI 组 | 探针失败 → `SKIP` + 原因；成功 → 逐个执行 | 环境限制不再伪装成回归 |
| 开关 | `-SkipUi` / `-RequireUi` | 前者跳过，后者让 `SKIP` 视为失败 |
| 汇总 | `PASS/FAIL/SKIP` 清单 + 计数 + 退出码 | 失败即断、无汇总的旧行为会丢信息 |

### 2.3 `test-audit-project.ps1`（新增，164 行）

位置：`.agents/skills/script-timeline-maintainer/scripts/test-audit-project.ps1`

审计器是 Harness 的守卫，它自己必须有回归。脚本在系统临时目录构造夹具仓库，跑**真实**审计脚本并断言其输出：

- 干净夹具 → exit 0、无 `FAIL`、无漂移 `WARN`
- 漂移夹具（记录未登记 / 索引状态不一致 / 版本不一致 / 测试未注册）→ 报出 4 条 `WARN`，仍 exit 0
- 同夹具 `-Strict` → exit 1
- 断裂索引链接 → `FAIL` + exit 1

### 2.4 入口与文档

| 文件 | 位置 | 改动 |
|---|---|---|
| `AGENTS.md` | 开始清单新增第 5 条 | 点名 `audit-project.ps1` 与 `run-checks.ps1`，并写明"UI 不可用时报 `SKIP`，不算通过" |
| `AGENTS.md` | 结束清单第 2–3 条 | 写回用户可见文档同步规则（`docs/CHANGELOG.md`、工具内「📖 说明」、`docs/使用说明.md`），并要求报告两个脚本的实际结论 |
| `docs/TESTING.md` | "当前逻辑测试"段 | 补探针语义、`audit-project.ps1`、`test-audit-project.ps1` |
| `docs/changes/012-*.md` | 新增 | 合同 → 实施 → 逐文件清单 → 回滚包 |
| `docs/changes/INDEX.md`、`docs/CURRENT_STATE.md` | 同步 | 登记 012、修正状态与风险描述 |

### 2.5 过程中额外发现并修掉的问题

这四个都不在初始诊断里，是写测试时暴露的：

1. **`git` 的 stderr 会杀死整个审计** —— 非 git 目录下 `git rev-parse` 写 stderr，PS 5.1 将其转为 ErrorRecord，`Stop` 策略下终止脚本。夹具测试第一版就撞上。
2. **`2>&1` 会污染探针结果** —— 首版探测把 Chromium 无害的 libpng 警告误报成"探测失败"，`SKIP` 原因完全错误。
3. **`electron --version` 不是有效 UI 信号** —— 实测返回 0，必须真的开窗。
4. **数组 splatting 对脚本按位置绑定** —— 自测一开始把 `-RepoRoot` 当路径值传入，必须用哈希表 splatting。

---

## 3. 验证证据

全部为实跑结果（Windows PowerShell 5.1）：

| 命令 | 结果 | 退出码 |
|---|---|---|
| `audit-project.ps1` | `PASS=9 WARN=1 FAIL=0` | 0 |
| `audit-project.ps1 -Strict` | `PASS=9 WARN=1 FAIL=0`（因版本 `WARN` 判红） | 1 |
| `test-audit-project.ps1` | 13 条断言全部 `PASS` | 0 |
| `run-checks.ps1` | `PASS=4 FAIL=0 SKIP=7`，`SKIP` 原因 `restricted sandbox blocks the UI process` | 0 |

审计器当前唯一的 `WARN` 是 `package.json=1.3.1 CHANGELOG=v1.5.0`，属已登记 OPEN 项，不是本轮缺陷。

新增检查项的实际覆盖：13 条改动记录全部登记、索引状态与记录一致、当前规划 012 唯一、34 份文档无 legacy 路径、11 个 `*-test.js` 全部注册。

---

## 4. 如何回滚

### 4.1 关键前提

工作树里有大量**未提交**改动（001–011 的全部产物）。因此：

- 只有 `audit-project.ps1` 和 `AGENTS.md` 在本轮开始前**等于 HEAD 版本**，可以直接 `git checkout`；
- `run-checks.ps1`、`docs/changes/INDEX.md`、`docs/CURRENT_STATE.md`、`docs/TESTING.md`、`docs/DATA_CONTRACT.md`、`docs/changes/001-*.md` 都含 001–011 的未提交改动，**整文件 checkout 会连带回退它们**；
- HEAD 的 `run-checks.ps1` 只含 4 个 Node 测试，**不含** 008–011 注册的 7 组 Electron 测试。

### 4.2 完全回滚（回到本轮之前）

```powershell
# 1. 恢复两个本轮之前等于 HEAD 的脚本/入口
git checkout -- .agents/skills/script-timeline-maintainer/scripts/audit-project.ps1 AGENTS.md

# 2. 删除新增文件
Remove-Item .agents/skills/script-timeline-maintainer/scripts/test-audit-project.ps1
Remove-Item docs/changes/012-harness-script-and-rule-repair.md

# 3. 手工重建 run-checks.ps1（不能用 git checkout）
#    在 HEAD 版本基础上重新加回 7 组 Electron 测试注册，保留 --headless --no-sandbox 与 $LASTEXITCODE 检查；
#    可参照 docs/changes/008/009/010/011 的"修改范围"逐条恢复。

# 4. 手工还原文档
#    docs/changes/INDEX.md：删除 012 行，当前规划改回 011
#    docs/CURRENT_STATE.md：删除 012 相关两句，最后核对改回 001–011
#    docs/TESTING.md：删除探针与新脚本段落，恢复原句
```

### 4.3 只回滚审计器（最小回滚）

```powershell
git checkout -- .agents/skills/script-timeline-maintainer/scripts/audit-project.ps1
# 回滚成功的判据：再跑该脚本会重新以 exit 1 崩溃（Invalid object passed in / rg 缺失）
```

### 4.4 回滚后的验收

| 检查 | 期望 |
|---|---|
| `audit-project.ps1` | 恢复为 exit 1（崩溃版） |
| `run-checks.ps1` | 仍能跑完 4 Node + 7 Electron 注册，无汇总段 |
| `git status` | 不出现 `test-audit-project.ps1` 与 `012-*.md` |

回滚不涉及产品数据、工作区、夹具或测试断言，**无需数据恢复**。

---

## 5. 接下来亟待解决的问题

### A. 需要你裁决（阻塞其他事）

1. **发布版本唯一事实源** —— `package.json` 1.3.1 / `CHANGELOG` v1.5.0 / git `18da56c` v1.5.0 / dist exe 1.3.1 四者不一致。定下 owner 后，`audit-project.ps1 -Strict` 才能转绿。
2. **`gap`/`pos` 的最终时间语义** —— `AGENTS.md` 明示为 OPEN；它决定持久化意义，不能由 agent 自行推进。

### B. Harness 层剩余

3. **Electron 七组测试必须在能开窗的环境复跑** —— 本沙箱只能 `SKIP`，当前最大的验证空洞。建议在 Codex CLI 或非沙箱终端跑一次 `run-checks.ps1 -RequireUi`。
4. **两个脚本无自动触发** —— 目前靠人手动调用。可选加轻量入口（如任务前/提交前跑 `audit-project.ps1`），但不要引入强制 Hook。
5. **`tests/_smoke*.html` 40 个遗留页面副本** + `docs/时间轴工具调研笔记.md`(28KB) —— 缺"不必读"清单，agent 一次 `glob tests` 会吃掉大量上下文。
6. **`SKILL.md` 路由是线性列表** —— 没有"症状 → 文档"映射，冷启动 agent 仍需自行判断该读哪份契约。

### C. 切片层（按你的指示延后）

7. **011 之后的候选**：事件块边缘缩放（resize）事务与取消、`window blur` / 捕获丢失。`CURRENT_STATE.md` 已记录。
8. **数据契约 OPEN 项**：修改包扩展字段与版本协商、备份位置/时机/数量、normalize 允许变化白名单、删除与级联关系（见 `docs/DATA_CONTRACT.md`）。

### D. 测试债

9. `docs/TESTING.md` 的"待建立"清单：v1、早期 v2、脱敏真实工作区副本、escape、手工布局、未知/异常字段夹具。

---

## 6. Git 状态与并发提示

- HEAD 仍为 `62b9068`，本轮**未提交、未推送**，未执行任何改变仓库状态的 Git 命令。
- 工作树包含 001–012 的全部未提交改动（含 2026-09-09 16:22–16:25 另一个会话完成的 011 收尾）。
- **并发提示**：本轮开始时检测到另一个会话正在修改同一工作区（`INDEX.md` 在读取后被改写）。本轮已基于其最新状态继续，`run-checks.ps1` 保留了它的 7 组 Electron 注册。若该会话仍在运行，提交前请先确认双方对同一文件的最后意图。
