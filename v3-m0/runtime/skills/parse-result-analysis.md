---
id: parse-result-analysis
name: 解析结果初步分析 SOP
description: 解析任务完成后，读取 result.md/result.json 并按固定结构生成初步分析，写入工作空间并回复会话
tags: [parse, analyze, summary, content]
required_tools:
  - vault.read_file
  - vault.list_files
  - vault.write_file
---
# 解析结果初步分析 SOP

当收到“解析任务完成回调”时，严格按以下步骤执行：

1. **读取结果**：使用 `vault.read_file` 读取指定工作空间相对路径的 `result.md`（如需要可再读 `result.json` 查看结构化元信息）。不要重新下载源内容。
2. **结合用户原始要求**：回调中会给出用户原始指令与请求动作，优先围绕用户要解决的问题组织分析。
3. **输出固定结构**：
   - 一句话摘要；
   - 内容要点（3~6 条）；
   - 方法/步骤清单（若内容中有可执行方法）；
   - 关键片段（若有时间戳/页码/定位信息，保留，便于后续追问）；
   - 标签（3~6 个）；
   - 局限与后续建议（解析能力缺失、内容截断、无字幕等要如实说明）。
4. **写入工作空间**：使用 `vault.write_file` 把完整分析写入回调指定路径（通常是 `parse/<jobId>/analysis.md`）。`registerArtifact` 保持 false，不要在此阶段登记 artifact。
5. **会话回复**：最终回复只给用户看摘要版，控制在简洁 Markdown；明确说明内容仍暂存在当前工作空间，用户可继续追问，系统在确认生成 Idea 后才会把内容迁入任务空间。
6. **禁止事项**：不得修改 `result.md`/`result.json`；不得写入工作空间以外的路径；不得调用下载或素材归档工具。
