# Phase 1 Slice 1.4d：UTC/IANA 本地日期与排期时区修正 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `executing-plans` to implement this plan task-by-task. 继续内联执行；步骤使用 checkbox（`- [x]`）跟踪。

**Goal:** 引入可验证的 IANA 时区日期工具，修复财富账本默认日期、账单解析兜底日期、Sentinel 去重日期与排期日键在东八区凌晨出现 -1 天的问题；`APP_TIMEZONE` 非法时启动即失败。

**Architecture:** `packages/shared/src/date.ts` 提供 `dateKeyInTimeZone`、`addDaysToDateKey`、`zonedDateTimeToUtcIso`；`config.appTimezone`（默认 `Asia/Shanghai`，用 Intl 校验）作为服务端统一时区。排期按本地日键迭代、以 IANA 时区 19:00 生成 UTC 时刻；账本/账单/Sentinel 使用同一时区日键。

**Tech Stack:** Zod 无需、Intl.DateTimeFormat、Vitest、Fastify。

---

## Tasks

- [x] shared `date.ts` + index 导出；helper：时区日键、日期键加法、本地时间→UTC ISO。
- [x] `config.appTimezone`：默认 `Asia/Shanghai`，非法 IANA 抛错；测试 helper 固定 `APP_TIMEZONE=Asia/Shanghai`。
- [x] 修复：
  - 财富账本默认日期与账单解析兜底日期；
  - Sentinel `todayStr`；
  - Scheduler `addDaysIsoDate`/locked 日键/冲突日期显示/19:00 本地时段生成。
- [x] 测试 `phase1-timezone-date.test.ts`：
  - UTC 16:30 → 东八区次日；
  - 跨年 date key；
  - 本地 19:00 → 11:00Z；
  - 排期窗口 `2026-12-19T00:00:00+08:00` 首日 slot startAt = `2026-12-19T11:00:00.000Z`。
- [x] `npm run verify` ALL GREEN。
- [x] 文档回写与提交：`refactor(phase1): fix iana local date handling`。
