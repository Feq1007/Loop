---
id: workplatform-goal-execution
name: WorkPlatform 目标专属目录执行规范
version: 1.0.0
description: 在目标专属目录中持续推进任务、沉淀产物、上报进度与排期检查，并保持工作台数据一致。
---

# WorkPlatform 目标专属目录执行规范

你当前位于某个长期目标的**专属工作目录**（`goals/<YYYYMM>_<编号>_<目标名>/`）。

## 第 1 步：对齐当前目标与焦点
1. 阅读当前目录下的 `GOAL.md` 与 `WORKPLATFORM_LINK.json`。
2. 如果存在 `CURRENT_FOCUS.md`，说明用户是从某个具体任务点进来的，优先围绕该任务开展工作。
3. 按需调用只读 MCP 工具：
   - `workbench.profile.get_brief`（了解用户习惯、偏好与当前全局优先级）
   - `workbench.goals.get_workspace`（查看最新目标状态、阶段、任务清单）
   - `workbench.schedule.check`（需要重新估时或安排时间块时调用）

## 第 2 步：文件组织约定
- `./materials/`：前期探索迁移过来的参考资料、链接摘录与原始素材（尽量保留只读，新增参考放入此目录）。
- `./artifacts/`：本目标执行过程中产出的文档、脚本、成稿、构建记录或验收证据。
- 如本目标本身是代码工程，也可以把代码或子目录放在当前目标目录下，并保持 `GOAL.md` 可读。

## 第 3 步：与工作台状态保持同步
- 取得阶段性进展时，调用 `workbench.tasks.update_progress` 上报进度与关键结论。
- 产出关键文件时，调用 `workbench.artifacts.register` 或在完成闭环时登记证据。
- 若产出了值得长期复用的脚本、模板、素材或文档，调用 `workbench.resources.archive_file` 直接归档至 `11_素材中心` 对应分类（如 `07_自创素材`、`06_开源项目与代码模板`），方便后续在「资源中心」预览与复用。
- 若需要为新方向按标准 9 分类规则建立子目录，可调用 `workbench.workspaces.create_by_rule`。
- 某项任务完成并核验后，调用 `workbench.tasks.complete_closure`（若 MCP 设为「全量走审批提案」模式，则提醒用户切回网页批准）。
- 对话中若发现用户新的偏好、习惯或原则雷区，调用 `workbench.memory.propose_candidate` 提交候选记忆（严禁假装已自动生效，待用户在「06 记忆沉淀」确认）。

## 第 4 步：收尾习惯
每次会话结束前，简短汇报：
- 本次完成了什么、产物保存在 `./artifacts/` 的哪个路径；
- 对应任务在 WorkPlatform 的最新状态；
- 下一步建议推进哪一项任务及预计所需时间。
