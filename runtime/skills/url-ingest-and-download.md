---
id: url-ingest-and-download
name: 链接抓取、下载与知识沉淀 SOP
description: 当用户提供任意网页链接、文档链接或视频链接时，自动识别类型、下载到任务目录、登记产物并提取核心要点
tags: [url, download, research, ingest]
required_tools:
  - net.fetch_url
  - net.download_url
  - vault.write_file
  - workbench.artifacts.register
  - workbench.tasks.update_progress
---
# 链接抓取、下载与知识沉淀 SOP

当用户输入或任务上下文包含 URL（网页文章、PDF/文件直链、B站/YouTube 视频链接等）时，严格按以下步骤执行：

1. **识别链接类型**：
   - 视频平台链接（YouTube / Bilibili / Vimeo / TikTok / 抖音等）或用户明确要求「下载」：优先调用 `net.download_url`，将媒体或文件下载至当前任务的 Vault 目录（`downloads/` 或 `media_ref/`）。
   - 文章/文档网页链接且用户希望阅读、总结或拆解：调用 `net.fetch_url` 提取正文文本与元数据；若用户明确要求保存原件或离线备份，同时调用 `net.download_url`。
2. **沉淀可读产物**：
   - 将提取的核心摘要、结构化大纲与行动项写入任务目录下的 Markdown 文件（使用 `vault.write_file`，例如 `notes/url_digest.md`）。
   - 调用 `workbench.artifacts.register` 将下载的文件或摘要 Markdown 正式登记为任务 Artifact，使 Web/App 端可直接预览或归档至 `11_素材中心`。
3. **回写任务状态**：
   - 若任务需要后续行动，调用 `workbench.tasks.update_progress` 更新进展、补充关键结论，并在必要时同步待办清单。
4. **安全红线**：
   - 严禁访问内网地址或越出 `VAULT_ROOT` 写入文件；下载大文件时遵守工具内置体积与超时上限。
