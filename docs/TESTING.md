# 测试与验证

状态：DECIDED
负责范围：测试入口、夹具和失败判据
最后核对：2026-09-06 / `18da56c`

## 当前逻辑测试

```powershell
node tests/beat-ripple-test.js
node tests/flow-routing-test.js
node tests/yoff-collision-test.js
node tests/escape-engine-test.js
```

也可运行 `.agents/skills/script-timeline-maintainer/scripts/run-checks.ps1`。

## 长期规则

- UI 测试从真实 `index.html` 入口驱动，逐步淘汰复制页面式 smoke。
- 固定夹具不能由被测实现生成预期。
- 断言行为、DOM、存储或纯函数契约；`PASS` 文本不是成功判据。
- 检查退出码、console error、page error 和超时。
- 数据兼容验证稳定 ID、正文、引用、手工布局和未知字段。
- 横纵受影响时使用同一夹具验证两种方向。

README 中“重新生成 `_smoke*.html` 并搜索 PASS”的内容描述的是现有遗留流程。本文件是重构期测试策略的权威来源：旧 smoke 暂时保留作回归参考，但不得继续复制为新测试的主要方式。

待建立：v1、早期 v2、当前真实工作区脱敏副本、escape、手工布局和未知/异常字段夹具。
