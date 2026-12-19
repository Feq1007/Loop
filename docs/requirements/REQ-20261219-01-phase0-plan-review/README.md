# REQ-20261219-01 重构总计划与 Phase 0 规格入库及二次复核

### 0. 元信息

| 字段 | 内容 |
|---|---|
| 需求编号 | REQ-20261219-01 |
| 状态 | 已完成（两份原始文档已入库；Phase 0 二次复核 PASS；`npm run verify` 全绿） |
| 优先级 | P0 |
| 涉及模块 | `docs/refactor/`、`AGENTS.md`、`README.md`、`package.json`、`start-dev.*`、`apps/server/src/config.ts`、`scripts/guardrails.mjs`、Phase 0 测试 |
| 提出日期 | 2026-12-19 |
| 来源 | 用户要求将原始重构总计划与 Phase 0 规格书保存到设计文档，并再次评审 Phase 0 是否已完成；全文原位于 `docs/需求文档.md`，现按 REQ-20261219-02 迁入本文件夹 |

### 1. 需求背景

原始 `refactoring_master_plan.md` 与 `phase0_spec.md` 位于仓库外的 Antigravity brain 目录，AI 会话无法稳定读取，存在“目标与第一阶段动作只存在于对话/外部文件”的再次跑偏风险。同时，Phase 0 四个切片完成后需要一次独立于实现者的复核，确认 5 项 Exit Gate、P0 安全验证与仓库/前端入口没有回归。

### 2. 场景

1. 新 AI 会话进入仓库：从 `AGENTS.md` 的文档权威顺序找到重构目标与第一阶段规格，再按需求台账和代码证据工作；
2. 人工/Agent 复核 Phase 0：按原始规格逐项检查 5 项 Exit Gate、4 个切片、9 项 P0 测试与分支/提交；
3. 开发者按 README 启动当前 Loop 前端：`npm run dev:server` + `npm run dev:web` 后能打开 8766 页面，且 Phase 0 的 CORS 白名单不破坏前端请求；
4. 复核发现非阻断问题时：在不改写四个 Phase 0 切片提交的前提下，以独立后续提交修复并登记。

### 3. 约束

- 两份原始 Markdown 必须原样入库并校验完整性，不篡改内容；
- 不进入 Phase 1；不重写 Loop 前端；不新增业务功能；不改写已有四个 Phase 0 切片提交；
- 复核必须基于规格、代码、测试与真实命令输出，不得只写口头结论；
- 修复仅限非阻断兼容/文档/测试问题，不得削弱 P0 安全不变量或新增 `LEGACY_ALLOWLIST` 项；
- 所有测试仍使用独立临时 SQLite/Vault，不写入 `data/workbench.db`；
- 需求自身要按最新文件夹规范独立保存，并在索引中登记。

### 4. 方案

- **基线入库**：将两份原始 Markdown 按字节复制到 `docs/refactor/`，用 SHA-256 校验；新增 `docs/refactor/README.md` 说明“总计划=目标、Phase 0 规格=第一阶段动作”；在 `AGENTS.md`/README 文档列表登记；`.gitattributes` 对两份基线禁用换行转换，保证 checkout 后字节稳定。
- **复核方法**：逐项核对 Phase 0 规格的 Exit Gate 与 Slice 0.1–0.4；检查分支/备份/提交；重跑 `npm run verify`；核查 9 项 P0 自动化用例与关键代码实现；结论写入 `docs/refactor/phase0_review_20261219.md`。
- **兼容修复（复核发现）**：
  1. 恢复 `npm run dev:web`，并在 `start-dev.bat/.sh` 同时启动 Loop UI；
  2. CORS 允许头补回旧 Loop 前端会发送的 `X-Workspace-Uid`（服务端不读取、不信任该头），默认/模板 Origin 补回本地 8766/8765；
  3. README/AGENTS 区分“当前 Loop 静态前端”与“Phase 2 React 19 目标”。
- **测试与守卫补强**：新增 CORS 预检测试；补 `parse/runner.py` 的 302 链路 SSRF 测试；守卫扫描扩展到 `apps/web/js`；不新增白名单。
- **文档一致化**：`docs/refactor/`、AGENTS、README、需求索引/需求文件夹互相链接；复核报告保留全部证据。

### 5. 测试用例

| 用例 | 内容 | 类型 | 预期 / 结果 |
|---|---|---|---|
| TC-01 | 原始文档字节完整性 | 命令/哈希 | 入库工作副本 SHA-256 与源文件一致（见下）；`.gitattributes` 固定这两份文件不转换换行 |
| TC-02 | `refactoring_master_plan.md` 哈希 | 命令 | `0DB95FF474294B0739280FA51B36F46ADFC10B25EF1997661A473B0B0679EE4D` |
| TC-03 | `phase0_spec.md` 哈希 | 命令 | `7E3BDA91717D16ACF213C6BF4F0C0BD33ADB5FF299274F498BA3D5812DAD9FBF` |
| TC-04 | 文档权威与索引 | 检查 | `AGENTS.md` 文档顺序、根 README、`docs/refactor/README.md` 均链接到基线 |
| TC-05 | CORS 预检兼容 | 自动化 TS | `OPTIONS /api/v1/loop/bootstrap` 对 `http://127.0.0.1:8766` + `X-Workspace-Uid` 返回允许头；未知 Origin 403 |
| TC-06 | Loop 静态页可访问 | 手动/临时启动 | `npm run dev:web` 后 `http://127.0.0.1:8766` 返回 HTTP 200，标题 `Loop · AI 个人工作台` |
| TC-07 | parse runner SSRF | 自动化 Python | 302 指向 `127.0.0.1:9` 时，第二跳前以 `SSRF_BLOCKED` 终止，只请求初始公网 URL |
| TC-08 | 守卫扫描范围 | 命令 | `apps/web/js` 纳入后扫描 0 命中，白名单无新增 |
| TC-09 | 最终门禁 | 命令 | `npm run verify` 退出码 0；TS 14/14、Python 14/14 |
| TC-10 | Phase 0 复核 | 文档检查 | 5 项 Exit Gate 全部 PASS；复核报告记录发现与修复 |

### 6. 验收标准

- 原始两份文档在 `docs/refactor/`，SHA-256 与源文件一致；`docs/refactor/README.md` 说明目标/阶段定位；
- `AGENTS.md`、README、需求索引已引用新基线并修正过时的前端描述；
- `npm run dev:web` 可启动并返回 Loop 页面；CORS 预检对 `http://127.0.0.1:8766` 的 `X-Workspace-Uid` 放行，对未知 Origin 拒绝；
- Vitest 14 个测试通过（2 个文件），Python unittest 14 个测试通过；`npm run verify` 退出码 0；
- Phase 0 复核报告结论为 PASS，逐项列出 Exit Gate、9 项测试和发现的非阻断问题；
- 不新增 `LEGACY_ALLOWLIST` 项；测试仍使用独立临时 SQLite/Vault。

### 7. 实施记录与验证

- 原始文档复制：
  - [refactoring_master_plan.md](<../../refactor/refactoring_master_plan.md>)
  - [phase0_spec.md](<../../refactor/phase0_spec.md>)
  - 索引：[docs/refactor/README.md](<../../refactor/README.md>)
- 复核报告：[phase0_review_20261219.md](<../../refactor/phase0_review_20261219.md>)（结论 PASS；F1 Loop `dev:web`/CORS 兼容、F2 守卫扫描范围、F3 基线未入库、F4 parse runner SSRF 测试覆盖）。
- 本次结果的独立提交：`c1d4c0c` — `docs(refactor): adopt original master plan and Phase 0 spec`。
- 验证：`npm run verify` 退出码 0；TS 14/14、Python 14/14；Loop 静态页临时启动返回 HTTP 200；CORS 预检测试通过。
- 后续组织：本需求原文按 REQ-20261219-02 从 `docs/需求文档.md` 迁移到本文件夹，原四条 Phase 0 切片提交保持不变。

### 8. 风险与未决

- Loop 静态前端只是 Phase 0 过渡实现，Phase 2 将按总计划替换为 React 19 SPA；本次只恢复可运行入口，不新增功能；
- 通用写工具的 `mcp_tool_call` 提案审批后自动执行仍留待 Phase 1；
- 本次不启动 Core/Worker 常驻服务，只验证 Loop 静态服务可启动并返回 200；
- 原始基线来自外部计划快照，后续修订必须先登记需求并评审，不直接改写原文件；
- 复核时 `data/` 已有运行期产物（gitignored），不是该复核的测试写入；如要清空需另行确认。
