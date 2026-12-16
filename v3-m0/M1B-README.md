# WorkPlatform AI v3.0 — M1-B 增量实现包说明

本增量包可直接覆盖解压至 `D:/WorkPlatform/v3-m0/` 目录中，在 100% 兼容 M0 与 M1-A 的前提下，落地 **M1-B 存量工作台无损迁入、v3 插件宿主、FTS5 知识检索与 Range 206 媒体流**。

## 已对齐的三项工程约定

1. **SenseVoice CLI 子进程接入（非 HTTP 服务）**：
   - 环境变量使用 `ASR_MODE=cli`、`SENSEVOICE_CLI_PATH=D:/Software/Tools/sensevice/llama-funasr-cli.exe`、`SENSEVOICE_MODEL_PATH` 与 `SENSEVOICE_CLI_ARGS=-m {model} -f {audio}`；
   - `media_runner.py` 通过 `ffmpeg` 提取 16kHz 单声道 WAV 后，以无 `shell=True` 的参数列表子进程调用 `llama-funasr-cli.exe` 生成 `transcript.json` 与 `breakdown.json`（模型路径未填写或测试链接不可下载时优雅降级）。
2. **`assets.vault_path` 数据库级唯一约束**：
   - `schema.ts` 与 `db/index.ts` 均强制建立 `uniq_assets_vault_path` 唯一索引，`registerAsset()` 采用 `onConflictDoUpdate` 原子仲裁，确保反复运行 `migrate:legacy` 零重复记录。
3. **主壳路由边界与多 Agent 隔离**：
   - 本包所有代码均隔离在 `v3-m0/` 工作树内，**零触碰** v2 主壳 `index.html`、`server.mjs`、`core/*`、`ui/*` 及 `vinyl-music` 相关文件；
   - 插件路由完全由 `plugin-host.ts` 注册表驱动（`findPluginByCategory`），不修改任何旧版分类硬编码分支。

## 验证步骤

### 1. 覆盖解压并执行静态检查

```bash
cd apps/server && npx tsc --noEmit && cd ../..
python -m py_compile apps/ai-worker/app/config.py apps/ai-worker/app/media_runner.py
```

### 2. 重启双进程（沿用 3891 / 8001 端口）

```bash
# 终端 1：TS Core
SERVER_PORT=3891 WORKER_URL=http://127.0.0.1:8001 npm run dev:server

# 终端 2：Python AI Worker
cd apps/ai-worker
TS_CORE_URL=http://127.0.0.1:3891 python -m uvicorn app.main:app --host 127.0.0.1 --port 8001 --reload
```

### 3. 运行 M1-B 全自动冒烟测试

```bash
TS_CORE_URL=http://127.0.0.1:3891 npm run smoke:m1b
```

### 4. 真实存量工作台目录预演（只读零风险）

在 `.env` 配置 `VAULT_ROOT` 后执行：

```bash
npm run migrate:legacy -- --dry-run
```
