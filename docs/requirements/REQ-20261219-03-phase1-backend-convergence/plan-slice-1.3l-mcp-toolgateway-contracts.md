# Phase 1 Slice 1.3l：MCP 与 ToolGateway 共享契约 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `executing-plans` to implement this plan task-by-task. 继续内联执行；步骤使用 checkbox（`- [x]`）跟踪。

**Goal:** 为 MCP 工具/资源/RPC、ToolGateway invoke 建立 shared response 契约，覆盖外部执行器闸门的 HTTP 合同；不改鉴权与防火墙逻辑。

**Architecture:** 新增 `contracts/mcp.ts`，定义 McpTool、工具调用结果、资源响应、JSON-RPC 响应、ToolGateway 响应（executed/proposal_intercepted/error）与输入。routes 对成功响应调用 Schema.parse；401 早退保持原样。

**Tech Stack:** Zod、Fastify、Vitest。

---

## File Structure

- Create: `packages/shared/src/contracts/mcp.ts`
- Modify: `packages/shared/src/index.ts`
- Modify: `apps/server/src/routes/api.ts`
- Create: `apps/server/tests/phase1-mcp-toolgateway-contracts.test.ts`
- Update requirement README/索引/root/plan。

---

### Tasks

- [x] `mcp.ts`：
  - `McpToolSchema`（name/description/riskLevel/requiresIdempotency/inputSchema）；
  - `McpToolEndpointResponseSchema`（工具结果/错误/ToolGateway 闸门）；
  - `McpToolsResponseSchema`、`McpResourceResponseSchema`、`McpRpcResponseSchema`；
  - `ToolGatewayInvokeInputSchema`、`ToolGatewayResponseSchema`。
- [x] routes：
  - GET `/mcp/tools`、GET `/mcp/resources`、POST `/mcp/tools/:name`、POST `/mcp`；
  - POST `/api/v1/tool-gateway/invoke`；
  - 在成功分支用 Schema.parse 包装；401/手动 400 早退保持。
- [x] 测试 `phase1-mcp-toolgateway-contracts.test.ts`：
  - 使用 X-Internal-Secret：MCP tools 列表、resources/read、tool call、JSON-RPC tools/list；
  - 用 registerOnly run + issueCapabilityToken 调用 ToolGateway：只读 executed、写 Proposal、非法 token 403；
  - 响应均经 shared Schema 解析。
- [x] `npm run verify` ALL GREEN。
- [x] 文档回写与提交：

```bash
git add -A
git commit -m "refactor(phase1): add mcp and tool gateway contracts"
```
