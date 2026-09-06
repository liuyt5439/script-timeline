# 工程文档维护

每轮结束至少更新当前 `docs/changes/NNN-*.md`、`docs/changes/INDEX.md` 和 `docs/CURRENT_STATE.md`。改动记录既是实施前合同，也是实施后的审查与回滚包。只有对应事实变化时才更新：产品边界 → `PROJECT.md`；模块职责 → `ARCHITECTURE.md`；数据契约 → `DATA_CONTRACT.md`；交互语义 → `INTERACTION_CONTRACTS.md`；测试入口 → `TESTING.md`；重要取舍 → `DECISIONS.md`；用户可见变化 → `CHANGELOG.md`；用户操作变化 → `使用说明.md`。

改动记录要写具体文件、实际行为、测试和回滚，但不记录调试流水。不要复制同一规则。每 3—5 个切片核对文档与代码，合并重复内容，将失效文档标记为 `SUPERSEDED` 并指向替代者。
