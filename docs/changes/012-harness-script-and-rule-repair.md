# 012：Harness 自检与验证脚本修复

状态：DONE
类型：HARNESS
所属阶段：Harness V1 修复与精修
服务的核心理念：让不同 AI 在可复现验证和显式 Git 边界下稳定交接。
最后核对：2026-09-09 / `62b9068` + 001–011 working tree

## 用户任务

修复 Harness 层自身的缺陷：自检脚本在本机无法运行、缺少账本一致性校验、验证脚本无法区分“环境不可用”和“测试失败”、入口规则遗漏用户可见文档同步。本轮只处理 Harness 层，不修改任何切片的实现。

## 现状与复现

- `audit-project.ps1` 在本机（仅 Windows PowerShell 5.1，无 pwsh 7）直接 exit 1：
  - 第 8 行 `Get-Content -LiteralPath package.json -Raw` 按系统 ANSI(GBK) 解码 UTF-8 无 BOM 文件，中文引号被吞，`ConvertFrom-Json` 抛 `Invalid object passed in`；
  - 第 20 行读 `INDEX.md` 同理，中文正则 `当前规划：` 在 GBK 解码下必然匹配失败；
  - 第 31 行依赖 `rg`，本机未安装，`$ErrorActionPreference='Stop'` 下抛 `CommandNotFoundException`。
- 该脚本是 Harness 唯一的确定性守卫，从未真正跑完。它只校验“当前规划”指向的记录文件存在，不校验 `changes/NNN-*.md` 与索引的双向一致性、索引状态与记录内状态是否一致、测试是否在 `run-checks.ps1` 中注册、版本事实源是否一致。
- 上述盲区在 2026-09-09 真实发生：011 已改代码、已写测试，但索引未登记、测试未注册、`CURRENT_STATE` 未更新，直到并发会话在 16:22–16:25 补做收尾。缺少机器守卫是根因，不是偶发失误。
- `run-checks.ps1` 顺序 `throw` 式执行：无汇总、失败即断；7 个测试依赖 Electron 真实入口，在受限沙箱下 Electron 以 `platform_channel.cc` FATAL（命名管道拒绝访问）崩溃，脚本无法区分“环境不可用”与“测试失败”。
- 版本事实源不一致：`package.json` = 1.3.1，`docs/CHANGELOG.md` 顶部 = v1.5.0，无 owner。
- `AGENTS.md` 结束清单未点名 `docs/CHANGELOG.md` / `docs/使用说明.md` / `js/app.js` 内置说明；该规则只存在于按需加载的 `references/documentation.md`。

## 本次决定

1. `audit-project.ps1` 改为收集式报告：全部检查跑完再汇总，输出 `[PASS]/[WARN]/[FAIL]` 清单。
   - 所有文件读取显式 `-Encoding UTF8`；脚本正文保持纯 ASCII，中文锚点用 `\uXXXX` 正则转义，不依赖 BOM。
   - 移除 `rg` 依赖，改用 `Get-ChildItem` + `Select-String`。
   - 新增账本一致性校验：记录是否登记、索引链接是否可解析、索引状态与记录内状态是否一致、当前规划记录是否唯一存在。
   - 新增测试注册校验：`tests/*-test.js` 是否在 `run-checks.ps1` 中被引用。
   - 新增版本事实源校验：`package.json` 与 `CHANGELOG.md` 顶部版本是否一致。
   - `FAIL` 只用于“审计本身不可信”（文件缺失、JSON 不可解析、legacy 路径残留、索引链接断裂）；事实漂移记为 `WARN`。
   - 默认 exit 0；`-Strict` 时存在 `WARN` 也 exit 1。
2. `run-checks.ps1` 改为收集式报告 + 环境探测：
   - 用独立探针（临时目录内 Electron 打开 `about:blank`）判断真实 UI 入口是否可用；不能用 `electron --version` 代替，实测该命令在受限沙箱下仍返回 0。
   - 探针失败时 UI 组标记 `SKIP` 并打印探针原因，不计为失败；新增 `-RequireUi` 让 `SKIP` 视为失败；新增 `-SkipUi` 跳过 UI 组。
   - 末尾输出 `PASS/FAIL/SKIP` 汇总清单，存在 `FAIL` 时 exit 1。
3. 新增 `scripts/test-audit-project.ps1`：用系统临时目录里的夹具仓库验证审计器本身，覆盖干净夹具、四类漂移、断裂索引链接和 `-Strict` 行为。
4. `AGENTS.md` 结束清单补回用户可见文档同步规则，并点名 Harness 脚本入口。

## 修改范围

- `.agents/skills/script-timeline-maintainer/scripts/audit-project.ps1`
- `.agents/skills/script-timeline-maintainer/scripts/run-checks.ps1`
- `.agents/skills/script-timeline-maintainer/scripts/test-audit-project.ps1`（新增）
- `docs/HARNESS_012_REPAIR_REPORT.md`（新增，交付报告）
- `AGENTS.md`、`docs/TESTING.md`
- 本文件 + `docs/changes/INDEX.md` + `docs/CURRENT_STATE.md`

## 非目标

- 不修改任何切片的实现、状态或测试断言；011 已由并发会话收尾，本轮不再触碰其记录与代码。
- 不修改产品代码、数据格式、兼容夹具或现有测试。
- 不决定发布版本号唯一来源（只做不一致检测）。
- 不新增 Hook、不引入新依赖、不改变脚本调用方式。

## 受影响数据与兼容夹具

无。本轮只改脚本与入口文档，不触碰工作区、项目、文件、修改包或测试夹具。

## 允许的规范化变化

无。

## 事务与撤销边界

不适用：无运行时数据路径。

## 横纵要求

不适用：无时间轴交互。

## 手工意图保护

不适用。

## 验收步骤

1. Windows PowerShell 5.1 下 `audit-project.ps1` exit 0，并输出完整 `PASS/WARN/FAIL` 报告。
2. `scripts/test-audit-project.ps1` 用临时夹具验证审计器：干净夹具无 `FAIL`；注入“记录未登记 / 索引状态不一致 / 版本不一致 / 测试未注册”后报出四条 `WARN`；注入“索引链接指向缺失文件”后报 `FAIL` 且 exit 1；`-Strict` 在仅有 `WARN` 时 exit 1。
3. 真实仓库 `audit-project.ps1 -Strict` 因版本事实源 `WARN` 而 exit 1；该 `WARN` 属已登记 OPEN 项。
4. `run-checks.ps1` 在受限沙箱下 exit 0：4 组 Node 测试 `PASS`，UI 组因探针失败 `SKIP` 并说明原因；`-RequireUi` 在同一环境下 exit 1。
5. 脚本正文纯 ASCII，无 BOM 依赖，不依赖 `rg`。
6. `AGENTS.md` 结束清单已点名用户可见文档与 Harness 脚本入口。

## 失败与回滚方式

`git checkout -- .agents/skills/script-timeline-maintainer/scripts/audit-project.ps1 AGENTS.md` 恢复原状；`run-checks.ps1` 需恢复到含七组 Electron 测试注册的 011 版本（本次改动前的 working tree 状态），或从记录中的脚本内容重建；删除 `scripts/test-audit-project.ps1` 与 `docs/changes/012-*.md`。本轮不删除任何测试或记录。

## 实际结果

- `audit-project.ps1` 已可在本机 Windows PowerShell 5.1 下完整运行（修复前 exit 1）。真实仓库输出 `PASS=9 WARN=1 FAIL=0`，exit 0；唯一 `WARN` 是已登记的版本事实源不一致。
- 修复过程中发现并解决两个同源缺陷：读取端全部改为显式 `-Encoding UTF8`（`package.json`、`INDEX.md`、记录文件）；调用 `git` 时临时放宽 `$ErrorActionPreference`，因为 PowerShell 5.1 会把重定向的原生 stderr 转成 ErrorRecord，在 `Stop` 策略下会终止整个审计。
- 移除 `rg` 依赖，改用 `Get-ChildItem` + `Select-String`；脚本正文保持纯 ASCII，中文锚点用 `\uXXXX` 正则转义。
- 新增检查全部生效：账本登记（13 条记录全部登记）、索引状态一致、当前规划唯一、模板存在、legacy 路径（34 份文档无残留）、测试注册（11 个 `*-test.js` 全部注册）、版本事实源（报出 1.3.1 vs v1.5.0）。
- `run-checks.ps1` 实测 `PASS=4 FAIL=0 SKIP=7`，exit 0；`SKIP` 原因由探针给出为 `restricted sandbox blocks the UI process`。修复前该环境下 Electron 组以原始崩溃输出混入失败，无法与真实回归区分。
- 修复过程中发现：`electron --version` 在受限沙箱下仍返回 0，不能作为 UI 可用性信号；探针必须真实开窗。另外 `2>&1` 会把原生 stderr 变成 ErrorRecord，导致首次实现的探测把 libpng 警告误报为探测失败，已用临时 `Continue` 包裹修正。
- 新增 `test-audit-project.ps1` 自测：13 条断言全部 `PASS`，覆盖干净夹具、四类漂移、`-Strict` 和断裂索引链接。
- 未修改任何产品代码、测试断言或 011 记录；`js/` 工作树保持本轮开始时的状态。
- 交付报告写入 `docs/HARNESS_012_REPAIR_REPORT.md`：含问题证据、逐文件改动位置、验证数据、精确回滚步骤与后续优先级。

## 具体改动清单

| 文件/数据 | 修改位置 | 改前 | 改后 | 原因 |
|---|---|---|---|---|
| `audit-project.ps1` | 全文 | 8 行崩溃、依赖 `rg`、只校验当前规划文件存在 | 收集式报告；显式 UTF-8；无 `rg`；账本/版本/注册/模板/legacy 检查；`-Strict` | 让唯一守卫真正可运行并覆盖已知盲区 |
| `run-checks.ps1` | 全文 | 顺序 `throw`，Electron 失败与崩溃不可区分 | 收集式；真实开窗探针；`SKIP`/`-RequireUi`/`-SkipUi`；汇总 | 区分环境限制与真实回归 |
| `test-audit-project.ps1` | 新增 | 无 | 夹具仓库自测 13 条断言 | 审计器自身需要回归 |
| `AGENTS.md` | 开始清单第 5 条、结束清单第 2–3 条 | 未提脚本入口；用户文档规则未点名 | 审计/验证入口；`CHANGELOG`/`使用说明`/内置说明点名 | 规则放回入口，不依赖按需 reference |
| `docs/TESTING.md` | 当前逻辑测试段 | 只提 `run-checks.ps1` | 补探针语义、`audit-project.ps1`、`test-audit-project.ps1` | 测试入口权威来源同步 |
| `docs/HARNESS_012_REPAIR_REPORT.md` | 新增 | 无 | 交付报告 | 供用户与接手者阅读 |
| 本记录、索引、当前状态 | 文档 | 011 状态 | 登记 012 结果 | 文档同步 |

## 审查提示

- 最需要复核：`WARN`/`FAIL` 分级是否符合预期——`FAIL` 只表示“审计不可信”，事实漂移一律 `WARN`，需要人工裁决时用 `-Strict` 收紧。
- 未改变但易误解：探针失败只影响 Electron 组，Node 组照常执行；`SKIP` 不等于通过，报告中必须带原因。
- 需要用户裁决的既有 `WARN`：`package.json` 1.3.1 与 `CHANGELOG` v1.5.0 不一致，属已登记 OPEN 项，本轮不决定唯一来源。

## 遗留 OPEN 项

- 发布版本号唯一来源仍未决定；审计器只报不一致（`-Strict` 因此为红）。
- `tests/_smoke*.html` 遗留页面副本与 `docs/时间轴工具调研笔记.md` 的“不必读”清单仍未处理。
- 审计器与验证器尚未纳入任何自动 Hook；仍需人手动调用。

## Git 授权

无 commit/push、切换分支或其他 Git 写操作权限；仅修改本地文件并运行只读检查。
