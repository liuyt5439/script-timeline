# 数据契约

状态：OPEN
负责范围：数据安全、兼容、迁移与删除
最后核对：2026-09-06 / `18da56c`

## 已确认

- 本地数据属于用户；导入、迁移和破坏性操作必须可恢复。
- 稳定 ID、正文、显式引用、手工布局和未知字段不得静默丢失。
- 严格验证少量核心包络，自定义/扩展字段保持开放。
- 外部数据应用：parse/validate → preview plan → in-memory transaction → verify invariants → atomic persist。
- 失败时内存、历史和持久存档保持应用前状态。
- normalize/migrate 应幂等；允许变化必须列入白名单。

必须覆盖工作区/项目/单文件导入导出、normalize/migrate、撤销重做、修改包和引擎切换。

## OPEN

- schema/app/engine/export 版本策略；
- 备份位置、时机和数量；
- normalize 允许变化白名单；
- extensions 数据停用和清理；
- 修改包的近期优先级；
- 各对象删除、解除链接和级联关系。
