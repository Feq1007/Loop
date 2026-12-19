# REQ-20261219-02 需求独立文件夹规范与 Phase 0 归档

### 0. 元信息

| 字段 | 内容 |
|---|---|
| 需求编号 | REQ-20261219-02 |
| 状态 | 已完成（规范落地；最新 Phase 0 相关需求已迁入独立文件夹；`npm run verify` 全绿） |
| 优先级 | P0 |
| 涉及模块 | `docs/requirements/`、`docs/需求文档.md`、`AGENTS.md`、`README.md`、`docs/refactor/README.md` |
| 提出日期 | 2026-12-19 |
| 来源 | 用户要求：所有需求都要单独保存在各自文件夹中，说明背景、场景、约束、方案、测试用例等；之前的算了，把最新的 Phase 0 单独拿出来后开始 |

### 1. 需求背景

此前需求台账集中在单个 `docs/需求文档.md` 中，旧需求、Phase 0 需求、复核需求和模板混在长文档里，难以独立查阅“这个需求为什么做、约束是什么、测试证据在哪里”。用户要求从最新 Phase 0 开始改为**一个需求一个文件夹**，每个需求在自己的位置说明背景、场景、约束、方案、测试用例等；更早需求不强制补迁。

### 2. 场景

1. **新需求启动**：作者先创建需求文件夹，写清背景、场景、约束、方案与测试用例，再开始代码或文档工作；
2. **需求评审/验收**：评审者从索引点进对应文件夹，能看到需求本身、约束边界、测试用例与真实结果；
3. **AI 协作交接**：新 AI 会话从 `AGENTS.md`、`docs/requirements/README.md` 和 `docs/需求文档.md` 索引找到需求完整记录，不再依赖对话或外部文件；
4. **历史追溯**：旧需求 `REQ-20261216-01`～`04` 仍在原需求文档中；Phase 0 相关最新需求完整迁到各自文件夹。

### 3. 约束

- **迁移范围**：只迁最新的 Phase 0 及其入库/复核需求（`REQ-20261218-01`、`REQ-20261219-01`）；不迁 `REQ-20261216-01`～`04`；
- **不改业务**：本次是需求文档组织方式变更，不改业务代码、不改前端、不改数据表、不进入 Phase 1；
- **不破坏基线与历史**：原始总计划/Phase 0 规格仍留在 `docs/refactor/` 且内容不变；四个 Phase 0 切片提交 `d934f6b`、`9c78931`、`8c06de7`、`b1cb7cf` 不改写；
- **目录规范**：需求放在 `docs/requirements/<REQ-ID>-<slug>/README.md`；必填 0～8 章节（元信息/背景/场景/约束/方案/测试用例/验收标准/实施记录与验证/风险与未决）；
- **单一正文来源**：新需求完整正文只在需求文件夹中，`docs/需求文档.md` 保留索引与历史需求全文，不再追加新需求全文；
- **内容安全**：需求文件夹不存放 `.env`、真实密钥、`data/` 运行数据库或个人数据；测试证据只引用路径与结果；
- **提交纪律**：实现/迁移完成后运行 `npm run verify` 并保持工作区干净。

### 4. 方案

- **规范与索引**：新增 [`docs/requirements/README.md`](../README.md)，定义命名、必填章节、流程、状态与索引，并附新需求模板。
- **迁入 Phase 0 需求**：
  - `docs/requirements/REQ-20261218-01-phase0/README.md`：从原 `REQ-20261218-01` 全文中重整，补齐 9 项 P0 测试用例、Exit Gate 与证据；
  - `docs/requirements/REQ-20261219-01-phase0-plan-review/README.md`：从原 `REQ-20261219-01` 全文迁移，保留原始文档入库、哈希与二次复核修复记录。
- **登记本规范需求**：新增 `docs/requirements/REQ-20261219-02-requirement-folders/README.md`（即本文件），作为新规范生效的第一条需求。
- **收口旧台账**：在 `docs/需求文档.md` 顶部更新维护规则；索引表中为迁移的三个需求加上文件夹链接；移除 `REQ-20261218-01`、`REQ-20261219-01` 全文和旧模板，文末改为迁出清单与新规范入口；`REQ-20261216-01`～`04` 保持原文不变。
- **权威顺序与入口**：更新 `AGENTS.md`（§7 提交检查、§8 文档权威、§9 需求文件夹规范）、根 `README.md` 文档清单、`docs/refactor/README.md` 的 Phase 0 需求入口。
- **不移动设计基线**：`docs/refactor/refactoring_master_plan.md`、`docs/refactor/phase0_spec.md`、`docs/refactor/phase0_review_20261219.md` 保持原位，由需求文件夹链接引用。

### 5. 测试用例

| 用例 | 内容 | 方式 | 预期 / 结果 |
|---|---|---|---|
| TC-01 | 三个迁入/新建需求目录均存在且各有 `README.md` | 命令列目录 + 文件检查 | `REQ-20261218-01-phase0`、`REQ-20261219-01-phase0-plan-review`、`REQ-20261219-02-requirement-folders` 均存在 |
| TC-02 | 每个需求 README 包含 0～8 必填章节 | PowerShell 检查标题 | 缺失章节为空（通过） |
| TC-03 | 需求索引链接可落地 | Markdown 路径检查 | 索引与 `docs/requirements/README.md` 指向的 README 均存在 |
| TC-04 | 旧台账不再保留已迁需求的全文 | `Select-String '^## REQ-20261218-01|^## REQ-20261219-01'` | 命中 0；索引行仍存在并指向文件夹 |
| TC-05 | 原始重构文档字节未变 | SHA-256 | `refactoring_master_plan.md`=`0DB95FF4…9EE4D`；`phase0_spec.md`=`7E3BDA91…AD9FBF` |
| TC-06 | 历史旧需求仍可查 | 检查 `docs/需求文档.md` | `REQ-20261216-01`～`04` 全文仍在，未迁移 |
| TC-07 | 不破坏代码门禁 | 命令 | `npm run verify` 退出码 0，`ALL GREEN` |
| TC-08 | Git 纪律 | Git 检查 | 变更独立提交，工作区干净，原四个 Phase 0 切片提交历史不变 |

验证记录（2026-12-19）：

- 目录、必填章节、索引与旧台账收口检查通过；旧标题在 `docs/需求文档.md` 中剩余 0 处；
- 两份原始基线哈希仍为 `0DB95FF474294B0739280FA51B36F46ADFC10B25EF1997661A473B0B0679EE4D` 与 `7E3BDA91717D16ACF213C6BF4F0C0BD33ADB5FF299274F498BA3D5812DAD9FBF`；
- `npm run verify`：`ALL GREEN`，退出码 0；TS 14/14、Python 14/14。

### 6. 验收标准

- `docs/requirements/README.md` 明确规范、必填章节、索引与模板；
- `REQ-20261218-01` 与 `REQ-20261219-01` 的完整需求正文已迁入各自文件夹，内容包含背景、场景、约束、方案、测试用例、验收与风险；
- 本规范需求以 `REQ-20261219-02` 独立登记在 `docs/requirements/REQ-20261219-02-requirement-folders/README.md` 并进入索引；
- `docs/需求文档.md` 不再保留迁移需求的全文和旧模板，但保留旧需求全文、索引行及迁出说明；
- `AGENTS.md`、根 README、`docs/refactor/README.md` 已指向新规范；
- 原始 Phase 0 基线文档与历史提交未被改写；
- `npm run verify` 退出码 0，工作区干净。

### 7. 实施记录与验证

- 新增：
  - `docs/requirements/README.md`
  - `docs/requirements/REQ-20261218-01-phase0/README.md`
  - `docs/requirements/REQ-20261219-01-phase0-plan-review/README.md`
  - `docs/requirements/REQ-20261219-02-requirement-folders/README.md`
- 修改：
  - `docs/需求文档.md`：顶部规则、索引链接、移除已迁全文与旧模板、文末迁出清单；
  - `AGENTS.md`：§7 提交检查、§8 文档权威、新增 §9 需求文件夹规范；
  - `README.md`、`docs/refactor/README.md`：文档入口。
- 提交：以 `docs(requirements): move Phase 0 into per-requirement folders` 独立提交，不改写历史提交。
- 验证：`npm run verify` exit 0；`git status` 干净；原始基线哈希保持不变。
- 规范生效：自本需求起，新需求先按 `docs/requirements/<REQ-ID>-<slug>/README.md` 建文件夹，再开始实现。

### 8. 风险与未决

- 本规范目前靠 `AGENTS.md` 与索引约定执行，未新增自动门禁脚本；后续如需强制，可在 `npm run verify` 中增加需求章节与链接校验。
- `REQ-20261216-01`～`04` 仍在 `docs/需求文档.md` 中，属于用户确认的“之前不迁”；历史检索需同时看该文件与 `docs/requirements/`。
- 需求文件夹与设计基线仍可能有两处指向（例如 Phase 0 规格在 `docs/refactor/`），通过索引与链接保持单一事实来源，不复制原文件。
- 本次只做组织方式变更，不改变 Phase 0 的已知未决事项（通用 `mcp_tool_call` 提案执行、Loop 静态前端 Phase 2 替换、`data/` 运行期产物）。
