# WorkPlatform AI v3.0 — M1-A 阶段验收报告

> 验收时间：2026-12-14 20:35–20:45 GMT+8
> 分支：`refactor`（worktree `D:/WorkPlatform`）
> 被测对象：`workplatform-v3-m1a-patch.zip`（18 文件）覆盖解压至 `D:/WorkPlatform/v3-m0/`
> 运行端口：TS Core `3891` / Python AI Worker `8001`（3890 被 v2 占用，未强杀）
> 结论：**PASS — M1-A 真实业务闭环成立，M0 回归无破坏**

---

## 一、验收结论速览

| 项 | 结果 |
|---|---|
| M1-A 全链路冒烟（8 步） | **8/8 PASS**，`=== ALL M1-A PIPELINE CHECKS PASSED ===` |
| M0 冒烟回归（7 步） | **7/7 PASS**，无破坏 |
| TS Core 类型检查 | `npx tsc --noEmit` 退出码 0 |
| Python 4 模块 AST 编译 | `py_compile` 通过 |
| schema 表数 | 13 表（M0 九表 + M1-A 四表） |
| 双进程健康 | core/worker 均 `3.1.0-m1a`，`workerOnline: true`，`llmMode: openai` |
| Git 安全隔离 | `.env` / `data/` / `vault_sandbox/` / `node_modules/` / `.venv/` 全部 IGNORED |

---

## 二、补丁包内容核对（18/18 文件就位）

| 层 | 文件 |
|---|---|
| 配置/文档 | `.gitignore`、`M1A-README.md`、`package.json`（新增 `smoke:m1a` 脚本） |
| DB | `apps/server/src/db/schema.ts`（13 表） |
| TS 领域服务 | `session-service.ts`、`job-service.ts`、`plugin-record-service.ts` |
| TS 路由/MCP/Outbox | `src/routes/api.ts`、`src/mcp/server.ts`、`src/outbox/worker.ts` |
| Python Worker | `app/main.py`、`app/media_runner.py`、`app/graphs/idea_brainstorm_graph.py`、`app/graphs/video_prep_graph.py` |
| 前端 | `apps/server/public/index.html`（联调台） |
| 插件资产 | `plugins/video-studio/agents/brainstorm-agent.yaml`、`skills/idea-brainstorm.md` |
| 测试 | `scripts/smoke-test-m1a.mjs` |

---

## 三、8 步闭环实测结果

```
[1/8] Health OK: 3.1.0-m1a
[2/8] Fast Lane Captured Idea: tsk_01M9T96AG8CW8E3P2Z9AW8683Y
[3/8] Elastic Escalation OK (messages=4)
[4/8] Promoted Session -> VID-202612-03 (tsk_01M9T96HQ8WBRJ63H7A0GPK24D)
[5/8] Async Media Breakdown Job Completed: job_01M9T96JVCM7CP2D7NW1EDDRF5 (100%)
[6/8] Callback R2 Approval Card Received: apr_01M9T96SCNSH0XT71Y3ZHCZZQT
[7/8] Resumed & Script Registered: 03_视频制作/VID-202612-03_.../script_v1.md
[8/8] Closure Done, Memory Distilled (mem_01M9T97EF5ASMWMCVKEYBP5D78), breakdown.json Verified!
=== ALL M1-A PIPELINE CHECKS PASSED ===
```

按架构红线逐条核对：

1. **弹性对话升维**：第 1 轮「闪念 + 参考链接」走 `fast_lane` 秒建 IDEA 卡片；第 2 轮「帮我调研…反差感」自动升 `deep_worker`，Worker 挂载 `idea-brainstorm.md` Skill + DeepSeek 调研后经 MCP 回写会话（messages=4）。✅
2. **Idea → VID 转化**：`/sessions/:id/promote` 生成 `VID-202612-03`，`task.promoted` 领域事件点火 video_prep_agent。✅
3. **两段式异步拉片**：首次 graph 检测参考链接 → `jobs.submit(video.download_breakdown, onCompleteEvent=video.breakdown_ready)` → 立即退出释放 Worker；media_runner 上报 0%→100% 完成，`breakdown.json` 落盘（4 段结构 + 2 条 ASR 亮点）。✅
4. **回调唤醒 + R2 审批**：Outbox 捕获 `video.breakdown_ready` → 第二次 `/runs` 唤醒选题 Agent → 结合拉片结构 + `user_confirmed` 记忆产出 3 选题 → `interrupt()` 挂起等待审批。✅
5. **原地恢复 + 剧本**：批准 `opt_1` 附修改意见 → `approval.approved` 事件驱动 `/runs/{threadId}/resume` → Checkpointer 恢复 → DeepSeek 生成分镜剧本 `script_v1.md` → 经 MCP 登记 artifact + 证据。✅
6. **强闭环 + 记忆沉淀**：`closure` 使任务 `done`/`closureStatus: verified`，沉淀 `inferred` 候选记忆（sourceId 指向该 VID 任务），Vault 单向投影 README.md / CONTEXT.md / breakdown.json 全部落盘。✅

> 媒体执行器本次为 `simulated_breakdown` 模式：测试参考链接是 `https://example.com/raytracing-ref`（不可真实下载），故走了高保真模拟拉片分支。本机已确认 `yt-dlp 2026.12.12` / `ffmpeg` 可用，真实链接场景的下载+抽帧+ASR 管线代码已在 `media_runner.py` 就位，未用真实视频做端到端验证（见遗留项）。

---

## 四、静态与兼容性验证

- **类型检查**：`cd apps/server && npx tsc --noEmit` → 退出码 0。
- **Python 编译**：`main.py` / `media_runner.py` / `idea_brainstorm_graph.py` / `video_prep_graph.py` 四模块 `py_compile` 通过。
- **schema**：13 表（M0 九表 + `ai_sessions` / `ai_messages` / `plugin_records` / `jobs`），保留 M0 全部表。
- **M0 回归**：`npm run smoke:m0` 7/7 通过，`=== ALL M0 PIPELINE CHECKS PASSED ===`。
- **数据库实测计数**：tasks 8 / ai_sessions 2 / ai_messages 10 / plugin_records 3 / jobs 3 / approvals 4 / artifacts 4 / memories 5 / acceptance_criteria 12 / acceptance_evidence 8 / domain_events 47 / outbox_events 47 / idempotency_cache 37。双库（workbench.db + ai_checkpoints.db）隔离正常。

---

## 五、过程记录：一次时序超时的定位（非缺陷）

首次运行原版 `smoke-test-m1a.mjs`，前 6 步通过、第 7 步 `Timeout waiting for: Resumed script artifact` 失败。定位过程：

1. 审批卡片确为 `approved`，`user_decision_json` 完整，`approval.approved` 事件携带正确 `workerThreadId`；
2. Worker 日志显示 `/runs/.../resume` 返回 200，无异常堆栈；
3. 直接调用 `generate_script_markdown()` → DeepSeek 正常返回剧本（1491 字符）；
4. 同步调用 `resume_video_prep_run()` → 返回 `status: completed` + `artifact_path`，剧本 7.4 KB 落地；
5. 结论：`waitFor` 默认 20s 超时，而 DeepSeek 生成剧本耗时超过该阈值——**功能正常，仅测试脚本超时窗口偏紧**。

处理：以临时脚本（仅将 `timeoutMs` 20000→90000，逻辑未改）重跑，8/8 全过；随后删除临时脚本。未修改补丁包任何文件。

---

## 六、遗留项（不阻断通过）

1. **测试脚本超时窗口**：`smoke-test-m1a.mjs` 的 `waitFor` 默认 20s，在 DeepSeek 负载较高时第 7 步可能超时。建议官方将默认值放宽至 60–90s（本次未改补丁文件）。
2. **真实媒体链路未端到端验证**：本次用模拟拉片，未用真实视频验证 yt-dlp 下载 / ffmpeg 抽帧 / SenseVoice ASR 的实测产物。需提供一个可访问的真实视频 URL 单独验证。
3. **DeepSeek base_url**：沿用 M0 预制的 `https://api.deepseek.com/v1`（主分支只存 key 未存链接），本次调研、选题、剧本三次 LLM 调用均成功，配置可用。
4. **Git 基线未提交**：`v3-m0/` 及 `docs/` 全部为未跟踪状态，`.gitignore` 为已修改状态；敏感路径已验证被忽略，可安全提交。
5. **双进程仍在后台运行**：3891 / 8001 端口进程未停止（如需释放可另行处理）。

---

## 七、红线遵守情况

- 未触碰 v2 的 `index.html` / `server.mjs` / `core/*` / `ui/*`（均在父目录 `D:/1.AINative/9.workplatform`，本次零改动）。
- 未强杀 3890 的 v2 服务；端口冲突用环境变量 `SERVER_PORT=3891` 绕过。
- 未修改补丁包 18 个文件（临时超时脚本用后即删）。
- 黑胶（vinyl-music）相关完全未介入。
