# WorkPlatform AI v3.0 · TS Core ↔ Python AI Worker 联动与 Skill 规范

> **文档类型**：双进程通信契约、Agent 动态装配与沙箱安全规范  
> **版本**：v3.0（家里常开 · 单机双进程版）  
> **配套视图**：`workplatform-v3-worker-flow.html`  
> **适用模块**：`apps/server`、`apps/ai-worker`、`plugins/*/agents`、`plugins/*/skills`

---

## 1. 双进程极简通信契约（`127.0.0.1` 回环）

TS Core（`:3890`）与 Python AI Worker（`:8100`）之间**不引入消息队列或 gRPC**，仅通过 3 组朴素的本机回环 HTTP/SSE 端点与 MCP 协议完成全部协作：

### 1.1 启动新运行：`POST http://127.0.0.1:8100/runs`

由 TS Core（用户对话升维、Outbox 事件消费者或定时哨兵）发起，内部携带共享密钥 `X-Internal-Secret`。

```json
{
  "runId": "run_01JXYZ...",
  "sessionId": "ses_01JXYZ...",
  "threadId": "thr_VID-202612-07_prep",
  "taskId": "tsk_01JXYZ...",
  "agentProfilePath": "plugins/video-studio/agents/video-prep-agent.yaml",
  "triggerEvent": "task.promoted",
  "userInput": "已附带 2 个参考链接，请完成拉片并结合我的风格出 3 个选题。",
  "mcpEndpoint": "http://127.0.0.1:3890/mcp",
  "mcpCallerToken": "jwt_scoped_to_task_and_plugin",
  "budgetOverride": {
    "maxSteps": 20,
    "maxRuntimeSec": 600,
    "maxCostUsd": 0.5
  }
}
```

### 1.2 跨天中断恢复：`POST http://127.0.0.1:8100/runs/{threadId}/resume`

当用户在 App/Web 点击审批卡片（`approvals.status` 变为 `approved` 或 `rejected`）后，TS Core 立即调用此接口原地恢复现场：

```json
{
  "approvalId": "apr_01JXYZ...",
  "decision": "approved",
  "userDecision": {
    "selectedOption": "option_2",
    "feedback": "开头 30 秒节奏更紧凑，去掉寒暄直接抛反直觉结论"
  },
  "mcpCallerToken": "jwt_refreshed_for_resume"
}
```

### 1.3 运行取消与健康检查
* `POST http://127.0.0.1:8100/runs/{threadId}/cancel`：用户手动中止或预算熔断时安全终止并清理子进程。
* `GET http://127.0.0.1:8100/health`：TS Core 每 15s 探活；若 Worker 重启，TS Core 自动扫描 `approvals(status='approved')` 与未完成 `jobs` 触发恢复。

### 1.4 统一 SSE 事件流（Python Worker → TS Core → Web/App）

`POST /runs` 与 `POST /runs/{threadId}/resume` 均返回 `text/event-stream`，TS Core 实时转发给前端并落库 `ai_messages`：

| SSE `event` 类型 | `data` 负载关键字段 | TS Core 处理动作 |
| :--- | :--- | :--- |
| `run_started` | `runId, threadId, profileId` | 更新 `ai_sessions.status = 'active'` |
| `step_started` / `step_completed` | `stepNo, nodeName, summary` | 推送进度条至 Web/App |
| `token` | `delta` | 流式输出对话内容 |
| `tool_started` / `tool_completed` | `toolName, argsSummary, ok, durationMs` | 记录工具调用摘要至 `ai_messages.meta_json` |
| `interrupt_waiting_approval` | `approvalId, reason` | 更新 `ai_sessions.status = 'waiting_approval'`，确认 Push 已发出 |
| `budget_exceeded` | `metric, limit, current` | 优雅暂停，通知用户“已达预算上限，请决定是否加额继续” |
| `run_completed` / `run_failed` | `finalMessage, tokenUsage, error?` | 写入最终消息与 Token 统计，关闭流 |

---

## 2. Deep Agents `interrupt()` 跨天挂起与恢复机制

**核心原则**：绝不让 Python 进程在内存中干等用户回复。

```text
[1. 正常运行] Agent 完成拉片 + 查资料 + 生成 3 个选题
       ↓
[2. 提交提案] 调用 MCP: workbench.approvals.submit_proposal(...) -> 返回 approvalId
       ↓
[3. 触发中断] LangGraph 执行 decision = interrupt({ "approvalId": approvalId })
       ↓
[4. 落盘退出] Checkpointer 自动将完整状态图序列化至 data/ai_checkpoints.db
              Worker 推送 SSE: interrupt_waiting_approval 并关闭 HTTP 连接，释放内存
       ↓
  ... (几小时甚至几天后，主机哪怕重启过，现场依然完好保存在 ai_checkpoints.db) ...
       ↓
[5. 用户拍板] 用户在手机 App 勾选选题2 + 语音补一句修改意见 -> TS Core 校验乐观锁
       ↓
[6. 原地恢复] TS Core 调 POST /runs/{threadId}/resume -> LangGraph Command(resume=userDecision)
              从 Checkpointer 秒级还原上下文，直接拿着用户意见继续写完整剧本
```

### 异常与幂等兜底
* **Worker 崩溃恢复**：若 Worker 在 `POST /resume` 执行一半崩溃，TS Core 的 Outbox/探活机制检测到 `approvals.status = 'executing'` 超时后，可安全重发 `resume`；所有 MCP 写工具均带 `idempotencyKey`，绝不会重复建任务或重复写产物。
* **长耗时本机 Job 不干等**：下载 1GB 视频 + `ffmpeg` 拉片可能耗时 10 分钟。Agent 调用 `workbench.jobs.submit(..., onCompleteEvent="video.breakdown_ready")` 后直接结束本次 Run；等本机 Job 跑完抛出回调事件，TS Core 再唤醒下一阶段 Run。**单次 Run 始终控制在 1~3 分钟的短平快窗口内**。

---

## 3. Agent Profile YAML 与 Markdown Skill 规范

系统永远只有 **1 个** Python `Agent Factory` 引擎，通过声明式文件为每个领域和流程动态装配能力。

### 3.1 Agent Profile Schema（`plugins/<id>/agents/*.yaml`）

```yaml
# 示例：plugins/video-studio/agents/video-prep-agent.yaml
id: video_prep_agent
version: "1.0"
name: 视频筹备与拉片专家
description: 负责参考片拉片、内外资料调研、结合个人习惯出选题与剧本

model:
  primary: cloud-reasoning       # 复杂规划/剧本用云端旗舰模型
  fallback: cloud-fast           # 降级模型
  local_for_sensitive: false     # 记账/日记类可设为 true 强制走本地量化模型

budget:
  max_steps: 20
  max_tool_calls: 35
  max_runtime_sec: 600
  max_cost_usd: 0.50

memory_scopes:
  - global
  - video-studio                 # 启动时自动拉取 scope="video-studio" 的已确认记忆

skills:
  - ../skills/video-breakdown.md
  - ../skills/topic-ideation.md
  - ../skills/script-writing.md

tools:                           # 最小权限原则：只挂载本角色需要的 MCP 工具子集
  - workbench.memory.search
  - workbench.knowledge.search
  - workbench.assets.search
  - workbench.plugins.state_patch
  - workbench.artifacts.register
  - workbench.approvals.submit_proposal
  - workbench.jobs.submit

subagents:                       # 允许派发的子 Agent
  - id: research_subagent
    model: cloud-fast
    tools: [web.search, workbench.knowledge.search]

interrupt_before:
  - workbench.approvals.submit_proposal
```

### 3.2 Markdown Skill 标准模板（`plugins/<id>/skills/*.md`）

Skill 是纯 Markdown 编写的专业 SOP，修改流程无需改一行代码。标准结构包含 YAML Frontmatter + 4 个固定章节：

```markdown
---
id: video-topic-ideation
version: "1.2"
applies_to: [video_prep_agent]
required_tools: [workbench.memory.search, workbench.approvals.submit_proposal]
---

# Skill：结合个人习惯的视频选题生成 SOP

## 1. 触发前提
- 已完成参考视频拉片（`studio.json` 中存在 `breakdown` 字段），或用户明确跳过拉片直接选题。

## 2. 执行步骤
1. **读取个人风格**：调用 `workbench.memory.search(scope="video-studio", confirmedOnly=true)`，提取用户偏好的叙事节奏、开头钩子与避坑规则。
2. **交叉查重**：调用 `workbench.knowledge.search` 检索个人书库中可引用的高密度案例。
3. **生成 3 个差异化方向**：每个方向必须包含「一句话核心反直觉观点」「预计时长」「目标受众痛点」「与参考片的差异点」。
4. **提交 R2 审批挂起**：调用 `workbench.approvals.submit_proposal` 渲染选题卡片并等待用户确认，严禁未经确认直接写完整逐字稿。

## 3. 输出约束
- 禁止空泛鸡汤标题；所有引用数据必须标明来源。
- 严禁把未确认的推断当成用户既定偏好。

## 4. 闭环沉淀钩子
- 若用户在审批时给出风格修改意见，在最终任务闭环时优先将其提炼为 `Procedural Memory` 候选。
```

---

## 4. 场景 3：自动开发任务与本地沙箱安全边界

针对「明确场景/架构/用例 → 自动开发与测试 → 通知验收」场景，因为涉及本地 Shell 与代码修改，必须执行最严格的 **4 层物理与权限隔离**：

| 防线层级 | 具体约束 | 违背后果与拦截机制 |
| :--- | :--- | :--- |
| **1. 规格前置门禁（R2）** | `dev_architect_agent` 必须先输出架构文档与可执行测试用例清单，经用户确认后才允许解锁编码工具 | 未批准前，MCP 拒绝签发带 `dev.sandbox` 权限的 Token |
| **2. 独立 Git Worktree 沙箱** | 编码子 Agent 只能在 `vault/.sandboxes/<taskId>/` 下由系统自动创建的独立 `git worktree` 分支运行，**禁止访问主工作目录与 `.env` 密钥** | 工具层强制 `isInsideDir(sandboxDir, targetPath)` 校验；Shell 白名单仅允许 `git / npm / pnpm / pytest / node` |
| **3. 预算与死循环硬熔断** | 单次自动开发强制限制 `max_steps=30`、最长 15 分钟、测试连续失败 3 次即停，严禁无限重试烧 Token | 触发熔断自动推送 `budget_exceeded` 卡片，附带当前报错日志交由人工介入 |
| **4. 证据聚合与 R3 合并闸门** | 测试全绿后，自动打包 Git Diff 摘要 + 测试报告为 `AcceptanceEvidence`；**`git merge main` / `git push` / 部署脚本锁定 R3** | R3 永不走 A2 自动放行，必须用户在 Web/App 检视 Diff 并手动点击批准 |