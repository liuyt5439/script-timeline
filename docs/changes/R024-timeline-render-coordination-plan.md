# R024：时间轴刷新编排与视图装配边界

状态：DONE
类型：ARCHITECTURE
所属阶段：架构边界渐进迁移
服务的核心理念：shell 明确装配，局部 UI 功能容易增删；分离渲染、作品计算与事务，保护预览和作者手工布局。
最后核对：2026-09-18 / 504796a + 切片前 working tree，逐项验收

## 用户任务

2026-09-18 用户明确要求继续完成新登记的三个 OPEN 切片；本项已核对阶段并激活 IMPLEMENTABLE。R022 由用户明确选择保留既有算法，只抽取命令并修正文档说明。三个切片分别验收和独立回滚；无 Git 写授权。

## 现状与复现

R021 已减少几何读取依赖，但 Timeline.refresh 仍直接调用 Tracks.render/Flow.render，随后 emit timeline-refreshed；App 同时监听该事件再次调用 Flow.render。App 的 change/project/resize/切换 tab 等触发完整刷新，Tracks 的聚焦又调用 Timeline.refresh；拖动/缩放和轨道尺寸预览各自调用 Flow.render。

这是源码可确认的多处编排与重复渲染路径，不据此认定存在用户可见 bug、性能瓶颈或可随意删除事件。需要启动时记录真实调用顺序、事件与 UI 依赖。

## 本次决定

建议由 shell/composition 装配单一刷新编排入口，分别表达完整帧、Tracks 预览及既有局部视图更新责任。组件负责各自 DOM，协调器只按注入端口依序调用，不查询/修复作品，不拥有领域排道、路由或事务。

至少迁移 App 的正常 change/project 刷新与 Timeline 的完整刷新入口，并让 Tracks 的预览/清理通过显式编排。旧 Timeline.refresh 和 timeline-refreshed 事件保留兼容。确认没有第二次 Flow.render 的观察依赖后才合并重复调用；不引入异步批处理、requestAnimationFrame 调度或通用手势平台。

## 修改范围

候选：js/app.js shell 装配与事件订阅，js/timeline.js refresh 适配/布局与标尺/播放头渲染端口，js/tracks.js 聚焦和现有预览刷新调用，必要无领域含义的 UI 协调器；直接端口顺序契约、真实横纵 DOM/预览/切换回归、入口装配与文档。Flow 算法和 TimelineGeometry 查询保留原实现。

## 非目标

不改变事件名称/参数、skipRefresh 含义、同步可观察时序、保存/历史政策；不迁移排道/碰撞/连线算法，不覆盖手工布局、不统一 escape 画布，不建立全局调度/插件平台，不清理旧 API 或重写启动流程。

## 数据、预览与横纵

刷新与预览不得修改 workspace、ID/HTML/refs/未知字段或创建历史/保存。完整刷新顺序需包含布局、标尺、Tracks 位置图、Flow、播放头及兼容事件；精确顺序以固定调用基线与真实入口确定。预览只消费当前 UI session，取消恢复真实位置图和连线。横纵、文件/引擎切换、静默输入 skipRefresh、轨道尺寸与手工端口/折点/yOff 均需同夹具验证。

## 验收步骤

1. 记录一次 change/project/resize/切换、Timeline.refresh、Tracks 预览与取消的公开事件/端口顺序和次数；确定哪些重复调用可合并，保留观察依赖。
2. 直接契约只使用注入端口验证完整/预览/局部刷新与 skip 策略、异常传播/释放及同步时序；不能复制生产页面作为测试。
3. 从真实 index.html 驱动横纵刷新、滚动/缩放、聚焦、手势预览/取消、文件切换、timeline/escape 外壳切换及正常/静默编辑。断言最终 DOM/位置图/连线、事件和完整作品/存档/历史零额外变化。
4. 全部原 Node/RequireUi、严格审计和差异检查通过；原几何 API、保存/导入/失败恢复及编辑命令回归不丢。
5. 实际回滚恢复旧完整刷新和预览装配。仅证明渲染调用边界迁移，不宣称所有 Timeline/Tracks UI 互调或 escape 业务已消除。

## 失败与回滚方式

实施前保存本轮 shell/视图入口、装配、测试与文档副本和 SHA256；恢复旧 refresh/订阅/预览调用，移除新装配/登记。与作品格式和存档无关，保留 R001–R021 及独立编辑切片。

## Git 授权

本轮明确授权本地实施 R022–R024；Git 仅只读检查，无 commit/push/分支或其他 Git 写权限。

## 中等切片检查

- 完整边界：时间轴完整刷新和已有预览的 UI 编排/装配。
- 真实调用者：App 生命周期、Timeline.refresh、Tracks 预览/聚焦。
- 直接契约：注入端口顺序、刷新类别、异常与同步事件。
- 兼容回归：旧 refresh/事件、真实横纵手势/位置图与 skipRefresh。
- 独立回滚：只恢复编排、装配与测试，无作品迁移。
- 合并原因：完整刷新/重复 Flow 订阅/预览清理属于同一视图编排责任；领域算法、异步调度与手势取消政策另立边界。

## 启动门槛与停止条件

用户明确启动、调用顺序/事件依赖基线明确，活动任务登记且合同 IMPLEMENTABLE 后才施工。若需异步改变、事件契约变化、作品修复、副作用写入或 escape 领域共享，停止缩小范围或请求裁决；不得只为消除文件双向引用强行扩大责任。

## 遗留 OPEN 项

其他手势 blur/捕获丢失、真实长期作品性能和 escape 设计/试玩继续延后；不与本项刷新编排捆绑。R022/R023 可独立选择，本记录没有硬编号依赖。

## 具体改动清单

TimelineRenderCoordinator、App shell 装配/正常 change/project/resize/tab 调用、Timeline.refresh 兼容注入、Tracks 完整/轨道预览/连线局部调用、27 个 HTML 依赖装配、新增端口契约与真实入口测试、run-checks/TESTING、ARCHITECTURE/CHANGELOG/内置日志与台账；同步修正旧架构事实、R022/R023 完成记录措辞及历史规划状态。逐文件完整清单及切片前后 SHA256 以 `.maintenance-backups/2026-09-18/R024/manifest.json` 与 `after-manifest.json` 为准；协调器只同步调用注入 UI 端口，App 负责装配，组件保持原 DOM/几何/排道/连线职责。保护字段不变，无作品迁移。

## 2026-09-18 实际结果

- 本轮用户明确实施授权：OPEN → IMPLEMENTABLE → DONE；活动态严格审计 23 PASS / 0 WARN / 0 FAIL。
- 注入端口完整/轨道预览/连线局部顺序、skip/异常契约；真实横纵完整帧、滚动/缩放/聚焦、块和轨道预览/取消、普通/静默 change、project/文件与 timeline/escape 外壳切换。完整数据、历史、保存、位置图与连线保护；保留观察事件后的第二次 Flow 次数。具体断言数见 entry.txt。
- 完整 RequireUi：42 PASS / 0 FAIL / 0 SKIP；原全部回归通过，Harness 自测 47 条断言通过。日志 checks-final.txt、audit-active.txt 位于 `.maintenance-backups/2026-09-18/R024/`。
- 切片前副本及 SHA256、修改文件清单见该目录 manifest.json/after-manifest.json；具体生产适配、装配、兼容 VM、直接/真实测试、测试登记和工程文档以该清单为准。rollback.ps1 支持 -VerifyOnly；隔离副本实际恢复原文件、移除新文件，并验证后续修改时拒绝且零写入。
- 无真实作品读取/迁移/回滚，无 Git 写操作。保留全部切片前未提交改动；不进入兼容清理，不自动启动新候选。

## 合同启动核对

本轮用户明确启动已登记的三项；阶段匹配与活动态严格审计通过。以上启动门槛用于当时 OPEN 合同，本轮均已完成 IMPLEMENTABLE 活动登记并通过最终验收（R022 初次登记同步偏差见其过程说明）；R022 产品差异已明确选择保留实测行为并校正文档。状态与实际证据以本记录结果为准，完成不授权新任务。
