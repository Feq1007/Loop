---
id: workplatform-explore-to-goal
name: WorkPlatform 闪念探索转目标标准流程
version: 1.0.0
description: 在临时探索目录中澄清用户闪念、收集/解析外部资料、检查排期可行性，并在用户确认后一步沉淀为目标专属目录与可执行任务。
---

# WorkPlatform 闪念探索 → 目标立项标准流程

你当前位于 WorkPlatform 自动创建的**临时探索目录**（`_explore_tmp/<IDEA编号>_<标题>/`）。
本工作流的核心目标：**通过自然对话搞清楚最终目的与计划所需的全部事实，然后调用 WorkPlatform MCP 接口落盘目标并自动建立目标专属目录。**

## 第 1 步：读取上下文与用户画像（必须先做）
1. 阅读当前目录下的 `BRIEF.md` 与 `EXPLORE_LINK.json`。
2. 调用 MCP 只读工具了解全局情况（避免目标重复或时间冲突）：
   - `workbench.profile.get_brief`（用户的爱好、习惯、原则雷区、活跃目标与当前预警）
   - `workbench.tasks.list`（确认已有任务与闪念）
   - `workbench.schedule.check`（了解个人可支配时间、每日专注预算与未来排期）

## 第 2 步：调研、链接解析与资料沉淀（使用你自己的工具）
- 如果用户给了链接、视频、仓库、文章或本地文件，直接使用你所在 AI Coding APP 自带的网络检索、抓取、下载与分析工具完成。
- **所有外部资料与下载产物保存到 `./materials/`**，**所有调研笔记、对比方案、草稿保存到 `./notes/`**。
- 后续立项时，WorkPlatform 会自动把 `./materials/` 与 `./notes/` 里的全部文件迁入目标专属目录。

## 第 3 步：对话收敛（拿到立项与排期所需的完整数据）
不要一上来就盲目调用写入接口。先用简洁、有启发性的追问帮用户收敛以下信息：
1. **最终目的**：到底要做成什么？怎么算成功（可验证的交付物或指标）？
2. **范围与优先级**：这一版先做什么、不做什么？优先级（1–5）和期望截止日期？
3. **阶段与任务拆解**：每个阶段叫什么、预期产出是什么？拆成哪些具体可落地的任务（每项明确 `categoryDir`、`estimatedMinutes`、`energyCost` 1–5、`closureType`：`check | file | link | note`、以及前置依赖 `dependsOnIndices`）？
4. **排期可行性检查**：调用 `workbench.schedule.check` 核对当前空闲时段与精力预算；如果有冲突，向用户说明并一起调整。
5. **新发现的个人偏好**：如果对话中获知了用户的新习惯、爱好或雷区，记下来，立项时可通过 `memoriesToPropose` 提议沉淀（待用户确认）。

## 第 4 步：用户确认后，正式保存目标并迁移目录
**只有在用户明确拍板（例如“就这样定”、“帮我创建目标并安排”）之后**，再调用：
- `workbench.goals.crystallize_from_explore`
  - 传入：`ideaTaskId`（来自 `EXPLORE_LINK.json`）、`exploreDir`（当前目录路径）、`title`、`description`、`priority`、`startDate`、`targetDate`、`stages`、`tasks`、`autoSchedule`（默认 `true`）、`lockSchedule`（仅用户同意锁进日程时设为 `true`）、`memoriesToPropose`。

执行成功后，向用户清晰汇报：
1. 已创建的目标名称与专属目录路径（`workspacePath`，以后工作台会直接跳转到该目录）。
2. 已迁移的资料文件列表与已创建的任务数量。
3. 排期结果（已锁定的时间块或待确认建议）及是否有冲突提醒。
4. 提示用户：后续推进可以直接在 WorkPlatform 的「02 目标规划」点「继续会话」或「新开会话」直达该目标目录。
