# REQ-20261221-03 多平台分享链接解析与截图 OCR 关键词提取

### 0. 元信息

| 字段 | 内容 |
|---|---|
| 需求编号 | REQ-20261221-03 |
| 状态 | 已完成 |
| 优先级 | P0 |
| 涉及模块 | `packages/shared`、`apps/ai-worker`、`apps/server`、`apps/web` |
| 提出日期 | 2026-12-21 |
| 来源 | `/goal` 主流程增强：支持抖音、X、小红书等常见 App 分享链接，支持截图 OCR 识别并提取关键词作为探讨补充，并补齐安全的会话文件预览接口 |

### 1. 需求背景

此前除 GitHub 仓库链接外，常见 App 分享链接（抖音、小红书、X、微博、即刻、微信公众号、知乎、B站等）在未安装 `yt-dlp` 或面对 JS 渲染壳时往往直接报错 `PARSER_UNAVAILABLE` 或提取不到内容；同时本机未安装 Umi-OCR/Tesseract，截图无法完成 OCR 文字识别与关键词提取。需要建立零外部依赖的 Windows 原生 WinRT OCR 兜底、统一关键词提取、多平台分享链接解析降级，并在前端支持 `Ctrl+V` 粘贴截图/拖拽与关键词标签展示。

### 2. 场景

- **常见平台分享链接解析**：支持嵌入在中文 App 分享文案中的短链/长链（如抖音 `v.douyin.com`、小红书 `xhslink.com`、X `x.com`/`twitter.com`、微博、即刻、B站 `b23.tv`、YouTube、微信公众号、知乎）；X 优先走 `api.fxtwitter.com` + `publish.twitter.com/oembed`；视频站点在无 `yt-dlp` 时自动降级抓取平台元信息与分享文案并明确提示。
- **截图粘贴 / 拖拽与 OCR 关键词提取**：探索页输入框支持 `Ctrl+V` 粘贴剪贴板截图、拖拽文件及发送前缩略图预览；Python Worker 按 `Umi-OCR` → `Tesseract` → Windows 原生 `WinRT OCR`（环境变量传路径防注入）顺序识别文本，提取关键词并写入 `result.md` / `result.json` 与探讨补充 Prompt。
- **安全会话空间文件预览**：新增 `GET /api/v1/sessions/:id/space/file?path=...`，严格校验路径位于当前会话临时空间或关联任务目录内，拦截目录穿越与跨会话读取（403）。

### 3. 约束

- 严禁将图片路径拼接进 PowerShell 命令字符串（统一通过 `WP_OCR_IMAGE_PATH` 环境变量传递）。
- 严格遵守 `packages/shared` 唯一契约与 `guardrails.mjs` 安全门禁，不新增 `LEGACY_ALLOWLIST`。
- 不在无 `yt-dlp` 时伪造视频流下载结果，必须以明确 warning 告知降级边界。

### 4. 方案

1. **共享契约 (`packages/shared`)**：
   - `sessions.ts`：`UrlHintKindSchema` 扩展为 `github_repo | github_resource | video | social_post | article | webpage`。
   - `parse-jobs.ts`：`ParseJobSummarySchema` 增加 `keywords`、`ocrEngine`、`parsedSummary`、`sourceTitle`。
2. **Python AI Worker (`apps/ai-worker/app/parse/runner.py`)**：
   - 新增 `_extract_keywords`（hashtag、中括号标题词、英文/技术词、中文 2–4 字高频词与停用词过滤）。
   - 新增 `_winrt_ocr_available` 与 `_ocr_with_winrt` 作为零安装兜底，接入 `_parse_image` 并输出 `### 提取关键词` 与 `ocrEngine`。
   - 新增 `_match_social_platform`、`_extract_x_status`、`_extract_meta_tags_from_html`、`_clean_share_text_from_instruction`、`_try_download_social_or_platform_url` 与 `_parse_social_share`；对全部解析结果兜底填充 `keywords` 与 `summary`。
3. **TS Core (`apps/server`)**：
   - `chat-intent-classifier.ts`：识别抖音/X/小红书/微博/即刻/公众号/知乎/arXiv/Medium/Substack/Notion；清理 App 分享套话；`buildParseSupplementPrompt` 注入提取关键词与 OCR 引擎信息。
   - `parse-job-service.ts`：改进 `extractUrls` 遇汉字/全角标点精准截断；`parseJobSummary` 输出 `keywords`/`ocrEngine`/`parsedSummary`/`sourceTitle`。
   - `session-service.ts` & `sessions-parse.ts`：`handleParseJobReady` 透传关键词与 OCR 引擎至 `system(ready)` 与 SSE；新增受限 `GET /api/v1/sessions/:id/space/file`。
4. **Web 前端 (`apps/web`)**：
   - `ExplorePage.tsx` & `explore.css`：输入框支持 `Ctrl+V` 粘贴截图、拖拽文件、图片缩略图预览；`JobRow` 与 `SystemParseNoticeCard` 展示 OCR 引擎徽章与关键词标签。

### 5. 测试用例

| 用例 | 类型 | 输入与预期 | 运行方式 | 结果 |
|---|---|---|---|---|
| 关键词提取与 WinRT OCR 图片解析 | 自动化 (Python unittest) | Mock WinRT OCR 返回中文路线图文本；断言提取关键词、写入 `ocrEngine=winrt-ocr` 与 `### 提取关键词` | `apps/ai-worker/tests/test_parse_runner.py` | PASS |
| X 推文解析与抖音无 yt-dlp 降级 | 自动化 (Python unittest) | Mock `fxtwitter` 与抖音 HTML；断言均输出 `social_post` 结构化内容、关键词及明确降级提示 | `apps/ai-worker/tests/test_parse_runner.py` | PASS |
| 中文分享文案 URL 截断与意图分类 | 自动化 (Server Vitest) | 抖音/X/小红书/公众号/知乎链接精准截断并分类为 `social_post`/`article` | `apps/server/tests/phase3-multiplatform-ocr-parse.test.ts` | PASS |
| OCR 元信息摘要与跨会话文件越界拦截 | 自动化 (Server Vitest) | `parseJobSummary` 暴露关键词/OCR；`space/file` 正常读本会话文件，越界与跨会话均返回 `403` | `apps/server/tests/phase3-multiplatform-ocr-parse.test.ts` | PASS |
| 全量门禁 | 自动化 (`npm run verify`) | 守卫、Web/Server 编译测试、Python compileall/unittest 全绿 | `npm run verify` | ALL GREEN |

### 6. 验收标准

- [x] 支持抖音、X、小红书、微博、即刻、微信公众号、知乎、B站等分享链接提取与解析
- [x] 支持截图 `Ctrl+V` 粘贴/拖拽、WinRT OCR 零依赖兜底与关键词自动提取
- [x] 关键词注入后续探讨上下文并在卡片展示
- [x] `GET /api/v1/sessions/:id/space/file` 严防目录穿越与跨会话访问
- [x] `npm run verify` 退出码 `0`（ALL GREEN）

### 7. 实施记录与验证

- 分支：`refactor/v3.5-unified`（基于 `2b9a3f4`）
- 变更文件（11 个代码与测试文件）：
  - `packages/shared/src/contracts/sessions.ts`
  - `packages/shared/src/contracts/parse-jobs.ts`
  - `apps/ai-worker/app/parse/runner.py`
  - `apps/ai-worker/tests/test_parse_runner.py`
  - `apps/server/src/domain/chat-intent-classifier.ts`
  - `apps/server/src/domain/parse-job-service.ts`
  - `apps/server/src/domain/session-service.ts`
  - `apps/server/src/routes/sessions-parse.ts`
  - `apps/server/tests/phase3-multiplatform-ocr-parse.test.ts`（新增）
  - `apps/web/src/pages/ExplorePage.tsx`
  - `apps/web/src/pages/explore.css`
- 验证中捕获并修复：
  - `ExplorePage.tsx` `attachment.mimeType` 可选链检查（TS18048）。
- `npm run verify` 实测结果（退出码 `0`，ALL GREEN）：
  - `guardrails.mjs`：`[guardrails] OK`（仅既有 `corsReflection` 1/1）
  - `apps/web`：`tsc --noEmit && vite build` 通过；Vitest **16 files / 60 tests passed**
  - `apps/server`：`tsc` 通过；Vitest **37 files / 107 tests passed**
  - `apps/ai-worker`：`compileall` 通过；unittest **36 tests in 0.533s OK**

### 8. 风险与未决

- 抖音/小红书等强反爬平台在无 Cookie / 无 `yt-dlp` 环境下可能仅返回分享文案与基础元信息，可配合截图粘贴 + WinRT OCR 补充信息；本切片完成后继续进入切片 2（重写探索与设计页对齐 Demo）。
