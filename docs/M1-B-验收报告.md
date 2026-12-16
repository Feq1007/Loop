# WorkPlatform AI v3.0 — M1-B 阶段验收报告

> 验收时间：2026-12-14 22:44–22:52 GMT+8
> 分支：`refactor`（worktree `D:/WorkPlatform`）
> 被测对象：`workplatform-v3-m1b-patch-v2.zip`（26 文件）覆盖解压至 `D:/WorkPlatform/v3-m0/`
> 运行端口：TS Core `3891` / Python AI Worker `8001`（3890 被 v2 占用，未强杀）
> 结论：**PASS — M1-B 存量无损迁入、v3 插件宿主、FTS5 与 Range 206 全链路成立；M1-A / M0 回归无破坏**

---

## 一、验收结论速览

| 项 | 结果 |
|---|---|
| M1-B 全链路冒烟（8 步） | **8/8 PASS**，`=== ALL M1-B PIPELINE CHECKS PASSED ===` |
| M1-A 冒烟回归（8 步） | **8/8 PASS**，无破坏（上次的 20s 超时本次未复现） |
| M0 冒烟回归（7 步） | **7/7 PASS**，无破坏 |
| TS Core 类型检查 | `npx tsc --noEmit` 退出码 0 |
| Python 语法检查 | `py_compile config.py media_runner.py` 通过 |
| 双进程健康 | core `3.2.0-m1b` / worker `3.1.0-m1a`，`workerOnline: true`，`llmMode: openai` |
| 插件宿主 | 自动发现 3 插件：`reading / video-studio / wealth-ledger` |
| Git 安全隔离 | `.env` / `data/` / `vault_sandbox/` / `node_modules/` / `.venv/` 全部 IGNORED |
| v2 主壳零触碰 | `index.html` / `server.mjs` / `core/*` / `ui/*` / 黑胶相关文件均未改动 |

---

## 二、补丁包内容核对（26/26 文件就位）

| 层 | 文件 |
|---|---|
| 配置/文档 | `.env.example`、`M1B-README.md`、`package.json`（version `3.2.0-m1b`，新增 `smoke:m1b`） |
| AI Worker | `apps/ai-worker/app/config.py`、`media_runner.py`（ffmpeg 提 16kHz WAV + 无 `shell=True` 调 `llama-funasr-cli.exe`） |
| DB / Core | `apps/server/src/db/{schema.ts,index.ts}`（`uniq_assets_vault_path` 唯一索引）、`domain/{asset-service,knowledge-service,vault-projector}.ts`、`plugins/plugin-host.ts`、`scripts/migrate-legacy.ts`、`{config,index}.ts`、`mcp/server.ts`、`routes/api.ts`、`public/index.html` |
| 插件 | `plugins/{video-studio,wealth-ledger,reading}/*`（manifest + agents + skills） |
| 冒烟 | `scripts/{smoke-test-m1a,smoke-test-m1b}.mjs` |

覆盖前已备份 15 个被替换的现有文件至临时目录（`.env.example`、`schema.ts`、`api.ts`、`media_runner.py` 等）；`.env`（DeepSeek 配置）不在包内，未被覆盖。

---

## 三、M1-B 冒烟 8 步逐项结果

| 步骤 | 验证点 | 结果 |
|---|---|---|
| 1/8 | Health + `vaultProjectionMode`（`v3_only`） | PASS |
| 2/8 | 插件宿主自动发现三插件 | PASS |
| 3/8 | 三插件 Mobile SDUI Hub Card（`schemaVersion=1.0` + `blocks[]`） | PASS |
| 4/8 | 存量 dry-run 扫描：task/library/ledger 各 found=1 | PASS |
| 5/8 | 正式导入幂等（二次 imported=0）+ 历史 README.md 未被覆写 | PASS |
| 6/8 | FTS5 知识全文检索命中「数据密集型应用系统设计」 | PASS |
| 7/8 | MCP 归档产物至 `11_素材中心/templates/` | PASS |
| 8/8 | HTTP Range 206 + 路径穿越 `../.env` 返回 404 | PASS |

---

## 四、三项工程约定核对

1. **SenseVoice CLI 子进程接入**：`.env.example` 已配 `ASR_MODE=cli`、`SENSEVOICE_CLI_PATH=D:/Software/Tools/sensevice/llama-funasr-cli.exe`；`media_runner.py` 以参数列表方式（无 `shell=True`）调用，ffmpeg 提取 16kHz WAV 后转录。设计评审时提出的「HTTP/CLI 形态不符」问题已修复。✅
2. **`assets.vault_path` 唯一约束**：`schema.ts` / `db/index.ts` 建立 `uniq_assets_vault_path`，`registerAsset()` 用 `onConflictDoUpdate`。设计评审提出的「幂等键缺约束」问题已修复，冒烟 5/8 二次导入零重复已验证。✅
3. **主壳路由边界**：插件路由由 `plugin-host.ts` 的 `findPluginByCategory` 注册表驱动，零触碰 v2 主壳；git status 确认 `index.html` / `server.mjs` / `core/*` / `ui/*` / 黑胶文件无改动。✅

---

## 五、需要注意的差异与遗留

1. **投影模式枚举命名**：M1-B 设计文档写 `VAULT_PROJECTION_MODE=read_only | new_tasks_only | full`，而 `config.ts` 实际实现为 `VaultProjectionMode = 'v3_only' | 'all' | 'disabled'`，当前默认 `v3_only`（语义对应 `new_tasks_only`）。功能等价但命名不一致——文档与代码需统一口径，避免后续配置时填错值。
2. **真实媒体链路仍未端到端实测**：冒烟 5/8 的降级路径（测试链接不可下载/模型路径）走优雅降级；本机 yt-dlp / ffmpeg / SenseVoice CLI 均可用，但未提供真实视频 URL 做 `yt-dlp 下载 → ffmpeg 抽帧 → ASR 转录 → breakdown.json` 的完整链路验证。M1-A 的媒体 Job 同样是 `example.com` 走 `simulated_breakdown`。
3. **真实存量目录未完成正式导入**：冒烟在 `vault_sandbox` 内造 fixture 验证迁移逻辑；对主工作树 `D:/1.AINative/9.workplatform/00_个人看板 ~ 11_素材中心` 的真实 dry-run 尚未执行（需切 `VAULT_ROOT` 且会读取真实目录，按「不开放」口径本次未动）。
4. **AI Worker 版本标识仍为 `3.1.0-m1a`**：TS Core 已升 `3.2.0-m1b`，Worker 未同步版本号（不影响功能，属标识一致性问题）。

---

## 六、状态与后续

- 双进程仍在后台运行：TS Core `3891`、AI Worker `8001`（未对外暴露，仅 127.0.0.1）。
- 未提交 git、未对外发布；refactor 分支仍有未跟踪/修改文件，提交前需再查 status 并确认无敏感路径入库。
- 备份的 15 个覆盖前文件保留在系统临时目录 `.../Temp/m1b-patch/backup/`，如需回滚可用。
