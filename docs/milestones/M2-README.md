# WorkPlatform AI v3.0 — M2 增量实现包说明

本增量包可直接覆盖解压至 `D:/WorkPlatform/v3-m0/` 目录中，在 100% 兼容 M0 / M1-A / M1-B / M1-C 的前提下，补齐 **全部 25 张核心业务表** 与 **场景 3（自动开发测试沙箱）、场景 4（跨周期行动复盘）、场景 5（主动阻塞哨兵与确定性排期）**。

## 核心交付清单

1. **完整 25 表数据库底座 (`schema.ts` + `db/index.ts`)**：
   - 在既有 17 表基础上，补齐目标与排期域最后 8 张表：`goals`、`goal_stages`、`milestones`、`goal_tasks`、`task_dependencies`、`plans`、`plan_versions`、`schedule_allocations`（启动自动幂等建表，兼容旧库）。
2. **场景 5 · 确定性排期优化器与主动阻塞哨兵 (`goal-service.ts` + `scheduler-service.ts` + `sentinel-service.ts`)**：
   - **DAG 无环校验**：建立任务前置依赖（`finish_to_start`）时自动执行 DFS 环路检测，杜绝死锁依赖；
   - **硬约束排期引擎**：结合任务依赖拓扑序、截止日期、已锁定时间块（`locked=true`）以及每日可用专注时长与精力预算（`dailyEnergyBudget`）生成版本化排期草案（`plan_versions`）；
   - **双驱动主动哨兵**：实时扫描临期/逾期任务、频繁延期项（`rescheduleCount >= 3`）、上游依赖阻塞项及超时未决审批卡片，去重后经 SSE 与移动端推送主动预警。
3. **场景 4 · 零幻觉 SQL 跨周期行动复盘 (`review-service.ts` + `review_analyst_graph.py`)**：
   - 全部统计指标（完成率、工时偏差、分类分布、目标推进度、闭环证据数）均由确定性 SQL 聚合生成，严禁模型编造数字；Python Worker 仅基于真实指标提炼结构化复盘建议与 `inferred` 候选记忆。
4. **场景 3 · 自动开发测试与独立 Git Worktree 沙箱 (`dev-sandbox-service.ts` + `dev_sandbox_graph.py` + `plugins/dev-studio/`)**：
   - `05_开发计划` 任务启动后自动初始化独立沙箱工作区，先提交 **R2 规格与测试清单审批**（`interrupt()` 挂起）；
   - 批准后在沙箱内自动编写实现与单元测试、运行测试套件并生成 `test_report.md` 与 `patch.diff` 注册为验收证据，最后挂起 **强制 R3 合并主干审批闸门**（`git.merge_main`，永不自动放行）。

## 验证步骤

### 1. 覆盖解压并执行静态检查

```bash
cd apps/server && npx tsc --noEmit && cd ../..
python -m py_compile apps/ai-worker/app/main.py apps/ai-worker/app/graphs/dev_sandbox_graph.py apps/ai-worker/app/graphs/review_analyst_graph.py
```

### 2. 重启双进程（沿用 3891 / 8001 端口）

```bash
# 终端 1：TS Core
SERVER_PORT=3891 WORKER_URL=http://127.0.0.1:8001 npm run dev:server

# 终端 2：Python AI Worker
cd apps/ai-worker
TS_CORE_URL=http://127.0.0.1:3891 python -m uvicorn app.main:app --host 127.0.0.1 --port 8001 --reload
```

### 3. 运行 M2 全链路自动化冒烟测试

```bash
TS_CORE_URL=http://127.0.0.1:3891 npm run smoke:m2
```

打开 `http://127.0.0.1:3891` 也可在控制台直接体验 **目标排期重算、哨兵扫描、月度 SQL 复盘** 与 **05_开发计划 R2→R3 沙箱闭环**。
