# Phase 1 Slice 1.4c：Worker HTTP 连接池、文档解析与临时文件清理 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `executing-plans` to implement this plan task-by-task. 继续内联执行；步骤使用 checkbox（`- [x]`）跟踪。

**Goal:** 完成 AI Worker 运行时加固收尾：httpx 客户端池化（保留手动逐跳 SSRF 重定向）、ffmpeg 抽帧移出阻塞路径、ASR 临时 wav 清理，并补齐 PDF/DOCX/XLSX 基础文本解析（仅标准库）。

**Architecture:** 新增 `app/http_client.py` 提供按配置缓存的 `httpx.AsyncClient` 与不关闭底层客户端的 `http_client_scope`；所有现有 `async with httpx.AsyncClient(...)` 改用 scope，lifespan 关闭。新增 `app/parse/documents.py` 标准库提取器（pypdf/python-docx/openpyxl 不可用时不依赖）。`parse/runner.py` 增加 `pdf/docx/xlsx` 分类与 `_parse_document` 分发，抽帧 `asyncio.to_thread`，ASR 完成或异常后删除 `audio_16k.wav`。

**Tech Stack:** Python 3.13、FastAPI、httpx、zipfile/xml.etree/zlib（stdlib）、unittest。

---

## File Structure

- Create: `apps/ai-worker/app/http_client.py`
- Create: `apps/ai-worker/app/parse/documents.py`
- Modify: `apps/ai-worker/app/main.py`
- Modify: `apps/ai-worker/app/runtime/tools.py`
- Modify: `apps/ai-worker/app/parse/runner.py`
- Create: `apps/ai-worker/tests/test_http_client_and_documents.py`
- Modify: `apps/ai-worker/tests/test_parse_runner.py`
- Update requirement README/索引/plan。

---

### Tasks

- [x] `http_client.py`：`get_http_client` 缓存同配置 client（timeout/trust_env/headers），`http_client_scope` 不关闭共享 client，`close_http_clients` 关闭并清空。
- [x] `main.py`：lifespan `finally` 调用 `close_http_clients`。
- [x] `tools.py`：4 处 AsyncClient 改用 `http_client_scope`；保持 `follow_redirects=False` 与安全重定向函数不变。
- [x] `parse/runner.py`：2 处 AsyncClient 改用 scope；`_extract_keyframes` 以 `asyncio.to_thread` 调用；`_maybe_asr` finally 清理 wav。
- [x] `documents.py`：`extract_docx_text`、`extract_xlsx_text`、`extract_pdf_text`（基础文本操作符）、`extract_document_text`。
- [x] `runner.py`：`_classify_content` 识别 `application/pdf`、`.pdf`、`.docx`、`.xlsx`；新增 `_parse_document` 与分发；保留旧 `.doc/.ppt/.pptx` 的明确不可用错误。
- [x] 测试：
  - `test_http_client_and_documents.py`：共享 client 复用/关闭；docx/xlsx/pdf 提取（临时 zip/最小 PDF）；`_classify_content` 新格式；
  - `test_parse_runner.py`：ASR 后 wav 被清理、抽帧在线程池调用（可用 sync 桩验证）。
- [x] `npm run verify` ALL GREEN（Python 测试数增长）。
- [x] 文档回写与提交：

```bash
git add -A
git commit -m "refactor(phase1): pool worker http and parse documents"
```
