import type { FastifyInstance } from 'fastify';
import {
  McpResourceResponseSchema,
  McpRpcResponseSchema,
  McpToolEndpointResponseSchema,
  McpToolsResponseSchema,
} from '@workplatform/shared';
import { invokeViaToolGateway, READ_ONLY_TOOL_NAMES } from '../ai-control/gateway/tool-gateway-service.js';
import { createProposal } from '../ai-control/proposals/proposal-service.js';
import { getWorkspaceLauncherPrefs } from '../domain/workspace-launcher-service.js';
import { resolveMcpAuth } from '../http-auth.js';
import { invokeMcpTool, listMcpResources, listMcpTools, readMcpResource } from '../mcp/server.js';

export function registerMcpRoutes(app: FastifyInstance) {
  // --- Workbench MCP Server（必须携带内部密钥或合法 CapabilityToken） ---
  app.get('/mcp/tools', async (req, reply) => {
    if (!resolveMcpAuth(req.headers)) return reply.code(401).send({ error: 'UNAUTHORIZED' });
    return McpToolsResponseSchema.parse({ tools: listMcpTools() });
  });

  app.get('/mcp/resources', async (req, reply) => {
    if (!resolveMcpAuth(req.headers)) return reply.code(401).send({ error: 'UNAUTHORIZED' });
    const { uri } = req.query as { uri: string };
    return McpResourceResponseSchema.parse({ ok: true, uri, data: readMcpResource(uri) });
  });

  app.post('/mcp/tools/:name', async (req, reply) => {
    const { name } = req.params as { name: string };
    const auth = resolveMcpAuth(req.headers);
    if (!auth) {
      return reply.code(401).send({ ok: false, error: 'UNAUTHORIZED' });
    }
    if (auth.kind === 'capability') {
      // 带 CapabilityToken 的调用统一走 ToolGateway：只读白名单执行，写工具转 Proposal。
      const res = await invokeViaToolGateway({
        token: auth.token,
        toolName: name,
        args: (req.body || {}) as Record<string, unknown>,
      });
      return reply.code(res.httpStatus).send(McpToolEndpointResponseSchema.parse(res));
    }
    try {
      const out = await invokeMcpTool(name, (req.body || {}) as Record<string, unknown>);
      return McpToolEndpointResponseSchema.parse(out);
    } catch (err) {
      return reply.code(400).send(
        McpToolEndpointResponseSchema.parse({ ok: false, error: (err as Error).message })
      );
    }
  });

  app.post('/mcp', async (req, reply) => {
    const auth = resolveMcpAuth(req.headers);
    if (!auth) {
      return reply.code(401).send({
        jsonrpc: '2.0',
        id: null,
        error: { code: -32001, message: 'UNAUTHORIZED' },
      });
    }
    const rpc = req.body as { id?: string | number | null; method: string; params?: any };
    const rpcOk = (id: string | number | null | undefined, result: unknown) =>
      McpRpcResponseSchema.parse({ jsonrpc: '2.0', id, result });
    const rpcErr = (id: string | number | null | undefined, code: number, message: string) =>
      McpRpcResponseSchema.parse({ jsonrpc: '2.0', id, error: { code, message } });
    try {
      if (rpc.method === 'initialize') {
        return rpcOk(rpc.id, {
          protocolVersion: '2025-03-26',
          capabilities: {
            tools: {},
            resources: {},
          },
          serverInfo: {
            name: 'workplatform-workbench',
            version: '3.6.0',
          },
        });
      }
      if (rpc.method === 'notifications/initialized') {
        return reply.code(202).send();
      }
      if (rpc.method === 'ping') {
        return rpcOk(rpc.id, {});
      }
      if (rpc.method === 'resources/list') {
        return rpcOk(rpc.id, { resources: listMcpResources() });
      }
      if (rpc.method === 'tools/list') {
        return rpcOk(rpc.id, { tools: listMcpTools() });
      }
      if (rpc.method === 'tools/call') {
        if (auth.kind === 'capability') {
          const out = await invokeViaToolGateway({
            token: auth.token,
            toolName: rpc.params.name,
            args: rpc.params.arguments || {},
          });
          if (!out.ok) {
            return rpcErr(rpc.id, out.httpStatus, out.error);
          }
          return rpcOk(rpc.id, { content: [{ type: 'text', text: JSON.stringify(out) }] });
        }
        const isExternalInteractive =
          req.headers['x-mcp-client'] === 'external-interactive';
        const toolName = String(rpc.params?.name || '');
        const toolArgs = (rpc.params?.arguments || {}) as Record<string, unknown>;
        if (
          isExternalInteractive &&
          getWorkspaceLauncherPrefs().mcpWriteMode === 'proposal_gate' &&
          !READ_ONLY_TOOL_NAMES.has(toolName)
        ) {
          const { proposal } = createProposal({
            operation: 'mcp_tool_call',
            targetType: 'mcp_tool_call',
            riskLevel: 'R2',
            rationale: `外部交互式 MCP 客户端请求执行 ${toolName}（当前为全量审批模式）`,
            payload: { toolName, args: toolArgs },
          });
          return rpcOk(rpc.id, {
            content: [
              {
                type: 'text',
                text: JSON.stringify({
                  ok: true,
                  mode: 'proposal_intercepted',
                  proposalId: proposal.id,
                  status: 'pending_approval',
                }),
              },
            ],
          });
        }
        const res = await invokeMcpTool(toolName, toolArgs);
        return rpcOk(rpc.id, { content: [{ type: 'text', text: JSON.stringify(res.data) }] });
      }
      if (rpc.method === 'resources/read') {
        const data = readMcpResource(rpc.params.uri);
        return rpcOk(rpc.id, {
          contents: [{ uri: rpc.params.uri, text: JSON.stringify(data) }],
        });
      }
      return rpcErr(rpc.id, -32601, `Unknown method: ${rpc.method}`);
    } catch (err) {
      return rpcErr(rpc.id, -32000, (err as Error).message);
    }
  });
}
