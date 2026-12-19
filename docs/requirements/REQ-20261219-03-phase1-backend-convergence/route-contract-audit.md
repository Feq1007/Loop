# Phase 1 路由共享契约覆盖审计（2026-12-19，含 1.3p 旧 approvals 路由移除）

## 审计方法

1. 读取 `apps/server/src/routes/api.ts` 中全部 `app.get/post/put/delete` 路由注册；
2. 对每个 handler 块检查是否包含 Zod `.parse(` 调用（请求或响应）；
3. 明确排除非 JSON 响应路由：
   - `GET /`：HTML/SPA 入口；
   - `GET /assets/*`：静态文件流；
   - `GET /api/v1/events/stream`：SSE；
   - `GET /api/v1/vault/stream`：二进制/Range 文件流；
4. 单独核对 `apps/server/src/routes/auth.ts` 与 `time-entries.ts` 的 parse；
5. 以 `scripts/guardrails.mjs` 的 `reqBodyAsAny` 规则作为辅助证据（baseline 已清零）。

## 审计结果

| 文件/类别 | 路由数 | 经 Schema.parse | 说明 |
| --- | ---: | ---: | --- |
| `api.ts` JSON handler | 111 | 111 | 含 `/api/v1/*` 与 `/mcp/*`、ToolGateway |
| `api.ts` 非 JSON | 4 | — | `/`、`/assets/*`、`events/stream`、`vault/stream` |
| `auth.ts` | 4 | 4 | users/me/login/logout |
| `time-entries.ts` | 2 | 2 | list/create |
| **JSON API 合计** | **117** | **117** | **100%** |

## 结论

- 审计时 **117/117** 个 JSON API 路由处理器均接入 `packages/shared` Schema 校验；
- `reqBodyAsAny` 白名单已从 `api.ts 9` 清零并删除该规则；
- 残余的非 JSON 路由均为显式排除项，不返回业务 JSON 响应。

## 限制

- 本审计是“Schema 接入覆盖率”检查，不等于所有嵌套字段均为严格 schema；复杂控制面（如 snapshot/handle/runtime 内部结构、部分 MCP resource 数据）使用 `z.unknown()` 作为扩展位，稳定字段仍按 shared Schema 校验；
- Slice 1.2e 已删除 4 张候选表，Slice 1.3p 已移除旧 `/api/v1/approvals` 兼容路由；
- 端点分类口径（核心 50 / 控制面 47 / 后续阶段 20）见 [route-surface-audit.md](<route-surface-audit.md>)；
- 主闭环与各领域的行为正确性由 Vitest/Python 测试覆盖；详见 [Phase 1 Exit Gate 报告](<phase1-exit-gate.md>)。
