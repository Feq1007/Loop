# WorkPlatform AI v3.0 — M1-A 增量实现包说明

本增量包可直接覆盖解压至你现有的 `v3-m0/` 目录中，在 100% 兼容 M0 九表与端口配置的前提下，补齐 **M1-A 真实业务闭环** 所需的全部能力：

1. **Git 安全隔离（`.gitignore`）**：默认忽略 `.env`、`data/`、`vault_sandbox/`、`node_modules/` 与 `.venv/`，可直接安全提交 `refactor` 分支基线。
2. **补齐 M1-A 四张核心数据表**：`ai_sessions`、`ai_messages`、`plugin_records`、`jobs`（自动幂等建表，不破坏已有 `workbench.db` 数据）。
3. **快通道（Fast Lane）与弹性升维（Elastic Escalation）**：
   - 同一会话内，简单记录/追问由 TS Core 快通道秒级响应；
   - 当检测到需要全网调研、多步拆解或用户点击「深度探讨」时，自动升级为 `deep_worker`，唤醒 Python Worker 挂载 `idea-brainstorm.md` Skill 推理并流式回传。
4. **两段式异步媒体拉片与 ASR Job 回调**：
   - `IDEA → VID` 转化后，若任务包含参考视频链接，Python Worker 自动提交 `video.download_breakdown` 后台 Job（`onCompleteEvent = "video.breakdown_ready"`）并立即释放 Worker 进程；
   - 本机媒体执行器（支持真实 `yt-dlp` / `ffmpeg` / 本地 ASR，或在无工具/测试链接时自动运行高保真多阶段拉片管线）实时回传 `0% → 100%` 进度至 Web/App；
   - Job 完成后，Outbox 捕获 `video.breakdown_ready` 自动唤醒第二阶段 Worker，结合 `studio.json` 拉片结构与用户习惯记忆产出 3 个差异化选题并进入 `interrupt()` R2 审批。

## 应用与验证步骤

### 1. 覆盖解压并执行类型检查

将压缩包内全部文件覆盖解压到 `D:/WorkPlatform/v3-m0/` 根目录后：

```bash
cd apps/server && npx tsc --noEmit && cd ../..
```

### 2. 重启双进程（沿用你的 3891 / 8001 端口约定）

```bash
# 终端 1：TS Core
SERVER_PORT=3891 WORKER_URL=http://127.0.0.1:8001 npm run dev:server

# 终端 2：Python AI Worker
cd apps/ai-worker
TS_CORE_URL=http://127.0.0.1:3891 python -m uvicorn app.main:app --host 127.0.0.1 --port 8001 --reload
```

### 3. 运行 M1-A 全链路自动化冒烟测试

```bash
TS_CORE_URL=http://127.0.0.1:3891 npm run smoke:m1a
```

同时打开 `http://127.0.0.1:3891` 可在联调台体验 **「灵感弹性对话（快通道 ↔ 深度升维）→ 转视频任务 → 实时拉片进度条 → R2 选题审批 → 剧本生成 → 强闭环与记忆沉淀」**。
