# REQ-20261220-12 AI 回复安全 React Markdown 渲染

### 0. 元信息

| 字段 | 内容 |
|---|---|
| 需求编号 | REQ-20261220-12 |
| 状态 | 已完成 |
| 优先级 | P1 |
| 涉及模块 | `apps/web`（设计系统 `MarkdownView`、探索页 `ExplorePage`、副驾驶 `CopilotChat`） |
| 提出日期 | 2026-12-20 |
| 来源 | 用户反馈 AI 回复未按 Markdown 渲染 |

### 1. 需求背景

探索页对话气泡、流式输出、右侧「方案对比」面板以及 AI 副驾驶（Copilot）此前直接用 `<p>{content}</p>` 渲染模型回复，导致标题、加粗、列表、代码块、引用和表格全部显示为原始 Markdown 符号，阅读体验差。同时受仓库安全约束（禁止原始 HTML 注入）限制，需要纯 React 元素实现的安全渲染组件。

### 2. 场景

- **探索页与副驾驶历史消息**：AI 助手消息自动按 Markdown 渲染（标题、加粗、斜体、删除线、行内代码、围栏代码块及语言标签、有序/无序列表、引用块、分隔线、表格、http/https 链接）；用户消息仍保留纯文本展示。
- **SSE 流式输出**：流式回复过程中实时按 Markdown 渲染，即使围栏代码块尚未闭合也能稳定渲染不报错。
- **安全边界场景**：`javascript:`、`data:`、`vbscript:` 等危险协议链接被降级为纯文本不生成可点击 `href`；原始 `<script>` 等 HTML 标签保持纯文本转义输出。

### 3. 约束

- 严禁使用原始 HTML 注入接口（遵循 `AGENTS.md` 硬禁令 #6 与 `scripts/guardrails.mjs` 的 `webUnsafeHtml` 检查）。
- 零新增第三方依赖（避免膨胀前端包体与供应链风险）。
- 样式严格复用 `tokens.css` 变量，零硬编码 hex/rgb/hsl 色值，零新增 `@keyframes`。

### 4. 方案

1. **纯 TS Markdown AST 解析器 (`apps/web/src/design-system/markdown-parser.ts`)**：
   - 块级解析：标题 `h1`–`h6`、围栏代码块（兼容未闭合流式块）、引用块、有序/无序列表、分隔线、表格、段落（保留单换行）。
   - 行内解析：行内代码、加粗、斜体、删除线、`[label](url)` 与裸 `http/https` 链接（严格协议白名单校验 `isSafeHttpUrl`）。
2. **React 渲染组件 (`apps/web/src/design-system/MarkdownView.tsx`) & 样式 (`components.css`)**：
   - 导出自 `apps/web/src/design-system/index.ts`。
   - 支持 `compact` 模式适配侧栏与「方案对比」卡片；外链统一附加 `target="_blank" rel="noopener noreferrer"`。
3. **接入生产视图**：
   - `apps/web/src/pages/ExplorePage.tsx`：`MessageBubble`（仅助手消息）、流式气泡、`CanvasOptions` 全部切换为 `<MarkdownView />`。
   - `apps/web/src/app/CopilotChat.tsx`：助手历史消息与流式文本切换为 `<MarkdownView compact />`。

### 5. 测试用例

| 用例 | 类型 | 输入与预期 | 运行方式 | 结果 |
|---|---|---|---|---|
| 块级与行内语法完整解析 | 自动化 (Web Vitest) | 含标题、加粗/斜体/删除线/行内代码/链接、无序与有序列表、引用、分隔线、表格、代码块；AST 类型与结构精确匹配 | `apps/web/tests/markdown-view.test.ts` | PASS |
| 流式未闭合代码块兼容 | 自动化 (Web Vitest) | 传入未闭合 ```` ```json\n{"a": 1 ````；正常产出 `code` 节点 | `apps/web/tests/markdown-view.test.ts` | PASS |
| 安全协议与原始 HTML 防护 | 自动化 (Web Vitest) | `javascript:`、`data:` 链接不产生 `link` 节点；`<script>alert(1)</script>` 保持纯文本 | `apps/web/tests/markdown-view.test.ts` | PASS |
| 守卫、令牌、动效与全量回归 | 自动化 (`npm run verify`) | `guardrails.mjs` `webUnsafeHtml`/`webHardcodedColor` 通过，Web/Server/Python 全绿 | `npm run verify` | ALL GREEN |

### 6. 验收标准

- [x] 纯 React 元素渲染 Markdown，零原始 HTML 注入、零新增依赖
- [x] `ExplorePage`（助手消息、流式回复、方案对比）与 `CopilotChat`（助手消息、流式回复）全部接入 `MarkdownView`
- [x] 危险链接协议被阻断，原始 HTML 标签按纯文本转义
- [x] 支持流式输出中未闭合的围栏代码块
- [x] 零硬编码色值、零新增 `@keyframes`、`npm run verify` 全绿通过

### 7. 实施记录与验证

- 分支：`refactor/v3.5-unified`（基于 `0f3f9ea`）
- 变更文件（7 个）：
  - `apps/web/src/design-system/markdown-parser.ts`（新增）
  - `apps/web/src/design-system/MarkdownView.tsx`（新增）
  - `apps/web/src/design-system/index.ts`
  - `apps/web/src/design-system/components.css`
  - `apps/web/src/pages/ExplorePage.tsx`
  - `apps/web/src/app/CopilotChat.tsx`
  - `apps/web/tests/markdown-view.test.ts`（新增）
- 验证中捕获并修复：
  - `MarkdownView.tsx` JSDoc 注释包含禁用词字面量触发 `guardrails.mjs` 正则误报，改写措辞后通过。
- `npm run verify` 实测结果（退出码 `0`，ALL GREEN）：
  - `guardrails.mjs`：`[guardrails] OK`
  - `apps/web`：构建通过；Vitest **16 files / 59 tests passed**
  - `apps/server`：`tsc` 通过；Vitest **35 files / 100 tests passed**
  - `apps/ai-worker`：`compileall` 通过；unittest **30 tests in 1.117s OK**

### 8. 风险与未决

- 当前轻量 AST 解析器覆盖日常对话高频 Markdown 语法；暂未支持多层嵌套列表、脚注或数学公式（KaTeX），后续按需扩展。
