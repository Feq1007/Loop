# REQ-20261219-12 记忆纠正与删除改用弹窗动效

### 0. 元信息

| 字段 | 内容 |
|---|---|
| 需求编号 | REQ-20261219-12 |
| 状态 | 已完成（2026-12-20） |
| 优先级 | P1 |
| 涉及模块 | `apps/web`：`MemoryPage.tsx`、`review-memory.css` |
| 提出日期 | 2026-12-20 |
| 来源 | 用户：「记忆修正和删除使用弹窗动效」 |
| 关系 | 使用 REQ-20261219-09/10 的动效图谱 #24「弹窗」= 设计系统 `Dialog`（[Dialog.tsx](<../../../../apps/web/src/design-system/Dialog.tsx>)）；[REQ-20261219-11](../REQ-20261219-11-motion-atlas-production-sync/README.md) 之后继续把生产交互同步到图谱动效 |

### 1. 需求背景

`MemoryPage` 的已确认记忆卡片此前是**卡片内联编辑**（`editingId` / `editText`，卡片里直接展开 textarea）和**浏览器原生 `window.confirm`** 删除。两者都不使用动效图谱 #24 的弹窗（设计系统 `Dialog`：遮罩 `loop-fade-in` + 面板 `loop-pop-in`、焦点陷阱、Esc 关闭、滚动锁）。用户要求「记忆修正和删除使用弹窗动效」。

### 2. 场景

1. 在卡片或列表视图的已确认记忆上点「纠正」→ 打开居中 Dialog「纠正这条记忆」，textarea 预填原内容并自动聚焦；可取消 / Esc / 保存修正；
2. 点「删除」→ 打开 Dialog「删除这条记忆？」显示待删内容摘要，取消 / 确认删除；Esc 可关闭；
3. 保存或删除进行中（`busyId`）时 Dialog `dismissible=false`，按钮禁用并显示「保存中… / 删除中…」；
4. 校验失败或 API 失败时错误信息显示在 Dialog 内部（`loop-field__error`），不关闭弹窗；
5. 待确认候选的「忽略 / 确认记住」和「全部确认」保持原行为不变。

### 3. 约束

- 直接使用设计系统 `Dialog`（与动效图谱 #24 的 `DialogDemo` 同一个组件），不新增另一套 modal；
- 不新增/修改 API：继续调用 `api.correctMemory(id, { newContent })` 与 `api.deleteMemory(id)`，提交成功后 `invalidate()` 既有三组 query；
- 保留 `busyId` 的防重入与并发保护；`correctTarget` / `deleteTarget` 存目标记忆对象，`dialogError` 独立于页面级 `error`；
- 不改共享契约、不新增假数据；验证时通过 Playwright route 拦截 POST/DELETE 返回成功响应，避免修改本地真实记忆。

### 4. 方案

- 状态：删掉 `editingId` / `editText`；新增 `correctTarget: Memory | null`、`correctText`、`deleteTarget: Memory | null`、`dialogError`；
- 新函数：`openCorrect/closeCorrect/saveEdit`（空内容提示「记忆内容不能为空」）、`openDelete/closeDelete/remove`；
- `memoryActions` 不再区分 editing，恒定渲染「纠正 / 删除」两个按钮，分别打开两个 Dialog；
- 网格与列表的渲染删掉 `editingId === memory.id` 分支（不再在原地变成 textarea）；
- 页面底部追加两个 `<Dialog>`：
  - **纠正**：`size="md"`、`dismissible={!correctBusy}`、`loop-field` + `loop-textarea`（`data-autofocus`、`aria-label="纠正记忆内容"`、rows 5、maxLength 2000）+ 内联 `loop-field__error` + `loop-actions`（取消 / 保存修正）；
  - **删除**：`size="sm"`、`dismissible={!deleteBusy}`、`.mem-delete-quote` 显示目标内容 + 错误 + `loop-actions`（取消 / 确认删除）；
- `review-memory.css` 新增 `.mem-delete-quote`（引用块样式，token only）；
- 弹窗动效来自 `Dialog` / `components.css` 既有 `loop-dialog-overlay { animation: loop-fade-in }` 与 `.loop-dialog { animation: loop-pop-in }`，未新增 keyframes。

### 5. 测试用例

| 用例 | 方式 | 输入与预期 | 结果 |
|---|---|---|---|
| TC-MEM-01 纠正弹窗打开/Esc | Playwright（dev `5173`，`#/hub/memory`，1440×1000） | reload 后 `.mem-card` 1 个、无内联 textarea；点「纠正」→ `.loop-dialog` 1 个、标题「纠正这条记忆」、textarea 预填原内容并成为 `activeElement`、overlay `animationName: loop-fade-in`、dialog `animationName: loop-pop-in`、`body.dataset.scrollLocked === 'true'`；Esc → 0 个 dialog、locked null | 通过 |
| TC-MEM-02 纠正保存 | 拦截 `POST /api/v1/memories/mem_seed_video_style/correct` 并返回成功；textarea 填「修正后的记忆：先给结论，再给证据。」→ 点击「保存修正」 | 请求体 `{"newContent":"修正后的记忆：先给结论，再给证据。"}`；dialog 关闭、scrollLocked null；Toast「记忆已纠正mem_seed_video_style」 | 通过（未写 dev DB） |
| TC-MEM-03 删除弹窗 | 拦截 `DELETE /api/v1/memories/mem_seed_video_style` 并返回 `{deleted:true, memoryId}`；点「删除」→ 点「确认删除」 | 弹窗前：标题「删除这条记忆？」、desc、`.mem-delete-quote` 显示原内容、button「取消 / 确认删除」、`animationName: loop-pop-in`、locked true；确认后 DELETE 被调用 1 次（`http://127.0.0.1:5173/api/v1/memories/mem_seed_video_style`）、dialog 0、Toast「记忆已删除…」、locked null | 通过（未写 dev DB） |
| TC-MEM-04 全量门禁 | `npm run verify` | Guardrails OK、Web 类型+构建+测试、Core 85/85、Python 25/25 | **ALL GREEN**：Web 39/39（9 文件）、Core 85/85（29 文件）、Python 25/25 |

### 6. 验收标准

- [x] 已确认记忆的「纠正」不再在卡片内展开 textarea，而是打开 `Dialog`（同图谱 #24）；
- [x] 「删除」不再调用 `window.confirm`，而是打开带待删内容的确认 `Dialog`；
- [x] 两个 Dialog 均有 `loop-fade-in` 遮罩 + `loop-pop-in` 面板动效、焦点陷阱、Esc 关闭、滚动锁；
- [x] 保存/删除仍调用既有真实 API；忙碌时不可关闭；错误留在 Dialog 内；
- [x] `npm run verify` ALL GREEN。

### 7. 实施记录与验证

- **实现提交**：`c54124d` `fix(web): use dialog motion for memory correction and deletion`（文档提交在其后）。
- 文件：`apps/web/src/pages/MemoryPage.tsx`、`apps/web/src/pages/review-memory.css`。
- 浏览器验证见 §5 TC-MEM-01～03；截图：[删除记忆确认 Dialog](<artifacts/p7-memory-dialog.png>)。
- 门禁：`npm run verify` ALL GREEN（Web 39/39、Core 85/85、Python 25/25）。

### 8. 风险与未决

- `Dialog` 目前是居中 `loop-pop-in`（与图谱 #24 `DialogDemo` 使用的同一个组件一致），仍**不是** demo `confirmModal` 的「从点击位置 `transform-origin` 放大」；点击原点动画是之前与用户确认先不做的项，本次没有顺带修改 `Dialog` 公共组件。
- 原 `.mem-edit*` / `.is-editing` 的 CSS 规则现在无人引用，留在 `review-memory.css`，后续可随清理切片删除（不影响构建与视觉）。
- 纠正内容沿用 `api.correctMemory` 的 contract（`newContent` 非空）；前端 textarea 设 `maxLength=2000` 只是 UI 上限，后端 contract 目前未设同等上限，若需强一致需要修改共享契约（本次未改）。
- 验证时不写本地 DB：通过 Playwright route 拦截 POST/DELETE 并成功返回。真实接口的字段与状态已由 TypeScript 类型与现有 contract 校验，但本次没有对生产数据库执行真实删除/修改。
