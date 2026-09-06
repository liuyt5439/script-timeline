# 当前工程状态

状态：DECIDED
负责范围：当前事实、已知风险、当前阶段与下一步
最后核对：2026-09-06 / Harness 内容提交 `a2e7d9f`
权威来源：本文件

## 当前基线

- 重构前代码基线：`18da56c`，保留在 Git 历史中，不删除、不重写。
- Harness 已通过内容提交 `a2e7d9f` 并入原私有仓库 `liuyt5439/script-timeline` 的 `main`。
- `package.json` 仍为 1.3.1；发布版本唯一来源尚未决定。
- 技术栈：原生 HTML/CSS/JavaScript，Electron 31，本地 JSON/localStorage。
- 已有时间轴、资料库、大纲、正文、便签、项目面板、修改包和 escape 引擎。
- 四组 Node 逻辑测试在 2026-09-06 通过：beat/ripple、flow routing、yOff collision、escape engine。

## 已知风险

- 多个主模块职责较重，但文件大小不构成立即拆分授权。
- 真实入口 UI 测试不足，大量 `_smoke*.html` 为页面副本。
- 导入失败原子性、未知字段全通道往返、修改包冲突和恢复演练尚无完整保证。
- `gap` 在现版本是抽象节拍间隔，不等于世界真实时间；未来语义仍为 OPEN。
- 文档和内置帮助存在重复维护。

## 当前阶段与下一步

已建立并校验项目级 Codex harness 与工程文档骨架；Repo Skill 格式、项目审计脚本、四组 Node 测试及无历史上下文的冷启动接手均已实际验证。改动记录统一进入 `docs/changes/`，兼作实施合同、审查清单和回滚说明。尚未修改产品代码。下一步：完善 `docs/changes/001-baseline-and-data-safety.md`，封存原始资产与现状，再把数据安全护栏拆成独立切片。

## Git 权限

本次 Harness 已按用户授权提交并推送。该授权仅覆盖 000 记录列出的 Harness、工程文档、README 测试说明及发布状态登记，不覆盖产品代码或后续 001 重构。
