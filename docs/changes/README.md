# 改动记录目录

每个工程切片使用一个编号文件，并登记到 `INDEX.md`。同一文件从实施前合同演进为实施后的具体改动、审查和回滚记录，避免重复维护多套文档。

状态顺序：`OPEN → IMPLEMENTABLE → DONE`；只有 IMPLEMENTABLE 才能修改生产逻辑。新记录从 `.agents/skills/script-timeline-maintainer/assets/change-record-template.md` 复制并填写。完成后保留最初目标和基线，追加逐文件清单、实际结果和精确回滚方式，不改写历史。

一个记录对应一组可一起审查、一起验证、一起回滚的修改。零散的同目标修补追加到原记录；目标或回滚边界不同则创建新编号。
