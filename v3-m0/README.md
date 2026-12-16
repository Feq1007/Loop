# WorkPlatform AI v3.0 — 运行说明（当前版本 3.6.0-runtime）

> **说明**：下方保留 M0 脚手架时期的目录与流程介绍，当前实际代码已扩展至 M0–M4、Agent OS Runtime 与 `content.parse` 主流程。
> 当前服务：TS Core `http://127.0.0.1:3891`（v2 旧主壳仍在 `3890`）、Python AI Worker `http://127.0.0.1:8001`。
> 接口见 [`docs/REST接口汇总.md`](../docs/REST接口汇总.md)，需求与主流程见 [`docs/需求文档.md`](../docs/需求文档.md)（REQ-20261216-01）。

本脚手架用于快速跑通 **WorkPlatform AI v3.0（家里常开 · 单机双进程版）** 的核心端到端验证管线：

> **Idea 捕获 → 转为视频任务（`IDEA → VID`）→ Outbox 事件自动唤醒 Python AI Worker → 加载 `video-studio` Skill & 读取已确认记忆 → 提交 R2 选题审批卡片并 `interrupt()` 挂起（持久化至 `ai_checkpoints.db`）→ Web/App 点确认并附修改意见 → Python Worker 原地恢复生成剧本产物并注册证据 → 强闭环验收（`done`）→ 自动提炼剪辑经验沉淀为 `inferred` 候选记忆 → 同步投影 `README.md` & `CONTEXT.md` 至 Vault。**

## 目录结构

```text
workplatform-v3-m0/
├── apps/
│   ├── server/                   # TS Core Server (Fastify + Drizzle + SQLite WAL + MCP Server)
│   │   ├── public/index.html     # 内置 M0 端到端可视化联调控制台 (Warm Editorial 风格)
│   │   └── src/
│   │       ├── db/               # Drizzle Schema (12 张 M0 核心表 + FTS5)
│   │       ├── domain/           # 任务/闭环、审批状态机、记忆库、原子 Vault 投影
│   │       ├── mcp/              # Workbench MCP Server (统一 Zod + 幂等 + R0~R3 闸门)
│   │       ├── outbox/           # Transactional Outbox 轮询与事件分发器
│   │       ├── routes/           # REST API + 全局 SSE 事件流
│   │       └── scripts/          # 存量 00_个人看板~11_素材中心 无损导入脚本
│   └── ai-worker/                # Python 独立 AI Worker (FastAPI + LangGraph AsyncSqliteSaver)
│       └── app/
│           ├── graphs/           # video_prep_graph (含 interrupt/resume) + memory_distiller
│           ├── loader.py         # 动态装配器 (按需读取 Plugin YAML & Markdown Skills)
│           └── mcp_client.py     # Workbench MCP 客户端 (只经由 MCP 读写业务)
├── plugins/
│   └── video-studio/             # 首个 v3 标杆插件 (manifest + agent YAML + Markdown Skills)
├── scripts/
│   └── smoke-test-m0.mjs         # 全自动 M0 闭环冒烟测试脚本
├── .env.example
├── start-dev.bat / start-dev.sh
└── package.json
```

## 快速启动（3 步跑通）

### 1. 安装依赖

要求：`Node.js >= 20`、`Python >= 3.10`

```bash
# 1) 复制环境变量（默认 LLM_MODE=mock，零 Key 即可验证完整控制面闭环）
cp .env.example .env

# 2) 安装 TS Core 依赖
cd apps/server && npm install && cd ../..

# 3) 安装 Python AI Worker 依赖（建议使用 venv）
cd apps/ai-worker
python -m venv .venv
# Windows: .venv\Scripts\activate  |  macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
cd ../..
```

### 2. 启动双进程

* **Windows**：直接双击 `start-dev.bat`
* **macOS / Linux**：`bash start-dev.sh`

启动后打开浏览器访问：**`http://127.0.0.1:3891`**（React SPA；M0 联调控制台仍可通过旧接口访问）。

### 3. 一键冒烟测试（自动化验证 7 步闭环）

保持两个服务运行，另开终端执行：

```bash
npm run smoke:m0
```

脚本会自动验证：创建 Idea → 转化为 `VID` 任务 → Python Worker 自动唤醒并挂起审批 → 模拟用户在 App 勾选「选题 2」并附修改意见 → Worker 从 Checkpointer 恢复生成剧本 → 强闭环验收 → 验证 `inferred` 候选记忆沉淀与磁盘 `README.md` / `CONTEXT.md` 投影。

## 无损导入存量工作台目录

默认 `.env` 指向 `./vault_sandbox` 以便安全测试。准备接入现有 `00_个人看板 ~ 11_素材中心` 目录时：

1. 修改 `.env` 中的 `VAULT_ROOT=/你的真实工作台根目录`
2. 先执行预演扫描（只读，不修改任何现有文件）：
   ```bash
   npm run migrate:legacy -- --dry-run
   ```
3. 确认映射无误后正式导入：
   ```bash
   npm run migrate:legacy
   ```
   > 导入过程**原地保留全部历史目录与文件**，只在 `data/workbench.db` 建立结构化索引与 `vault_path` 指针。

## 切换真实大模型

将 `.env` 中的 `LLM_MODE=mock` 改为 `LLM_MODE=openai`，填入任意 OpenAI 兼容接口（云端旗舰模型或本机量化模型地址 `OPENAI_BASE_URL`）并重启 Python Worker 即可。
