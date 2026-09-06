# 架构边界

状态：DECIDED
负责范围：整改遵循的职责和依赖方向
最后核对：2026-09-06 / `18da56c`

- 渐进整改，不推倒重写；当前阶段不换技术栈。
- 功能按变化原因隔离：timeline、flow、library、outline、editor、notes、escape。
- 核心只承担稳定 ID、存取、事务/撤销、引用、版本和错误隔离。
- shared 只接纳已有两个真实调用者、变化规律相同的代码。
- 事实数据、结构关系、用户布局和临时 UI 状态分开。
- 目标结构是职责地图，不是一次搬迁任务。

依赖方向：`app/shell → features → core`；shared 只提供无业务含义的纯工具。feature 不得绕过 core 的数据安全和事务边界；core 不得依赖页面 DOM 或作品专用规则。

当前只有 timeline 与 escape。先特征化生命周期；只有重复分派造成实际维护成本时才抽取最小适配器，不建设第三方插件 SDK。
