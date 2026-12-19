import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import {
  McpResourceResponseSchema,
  McpRpcResponseSchema,
  McpToolEndpointResponseSchema,
  McpToolsResponseSchema,
  ToolGatewayResponseSchema,
} from '@workplatform/shared';
import { createIsolatedTestEnv } from './helpers/test-env.js';

const env = createIsolatedTestEnv();
let app: FastifyInstance | null = null;
let dbModule: typeof import('../src/db/index.js') | undefined;
const internalHeaders = { 'x-internal-secret': 'test-internal-secret' };

beforeAll(async () => {
  const { buildApp } = await import('../src/app.js');
  dbModule = await import('../src/db/index.js');
  app = await buildApp({ logger: false });
  await app.ready();
});

afterAll(async () => {
  await app?.close();
  dbModule?.sqlite.close();
  env.restore();
});

describe('Phase 1 MCP and ToolGateway contracts', () => {
  it('validates MCP tool list, resource, tool call and JSON-RPC responses', async () => {
    const tools = await app!.inject({
      method: 'GET',
      url: '/mcp/tools',
      headers: internalHeaders,
    });
    expect(tools.statusCode).toBe(200);
    expect(
      McpToolsResponseSchema.parse(tools.json()).tools.some((t) => t.name === 'workbench.tasks.list')
    ).toBe(true);

    const resource = await app!.inject({
      method: 'GET',
      url: '/mcp/resources?uri=workbench%3A%2F%2Fplugins%2Fregistry',
      headers: internalHeaders,
    });
    expect(resource.statusCode).toBe(200);
    McpResourceResponseSchema.parse(resource.json());

    const call = await app!.inject({
      method: 'POST',
      url: '/mcp/tools/workbench.tasks.list',
      headers: internalHeaders,
      payload: { limit: 10 },
    });
    expect(call.statusCode).toBe(200);
    expect(McpToolEndpointResponseSchema.parse(call.json()).ok).toBe(true);

    const rpc = await app!.inject({
      method: 'POST',
      url: '/mcp',
      headers: internalHeaders,
      payload: { jsonrpc: '2.0', id: 1, method: 'tools/list' },
    });
    expect(rpc.statusCode).toBe(200);
    const rpcBody = McpRpcResponseSchema.parse(rpc.json());
    expect('result' in rpcBody).toBe(true);
  });

  it('validates ToolGateway executed/proposal/error responses', async () => {
    const runRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/runtime/runs',
      payload: { prompt: 'mcp gateway contract run', registerOnly: true },
    });
    const runId = runRes.json().data.id;

    const { issueCapabilityToken } = await import(
      '../src/ai-control/orchestrator/capability-token-service.js'
    );
    const token = issueCapabilityToken({
      runId,
      rootRunId: runId,
      executorId: 'mcp_contract_executor',
      allowedTools: ['workbench.tasks.list', 'workbench.tasks.update_fields'],
      ttlSeconds: 300,
    });

    const read = await app!.inject({
      method: 'POST',
      url: '/api/v1/tool-gateway/invoke',
      headers: { 'x-capability-token': token.token },
      payload: { toolName: 'workbench.tasks.list', args: { limit: 10 } },
    });
    expect(read.statusCode).toBe(200);
    const readBody = ToolGatewayResponseSchema.parse(read.json());
    expect(readBody.ok).toBe(true);
    if (readBody.ok) expect(readBody.mode).toBe('executed');

    const write = await app!.inject({
      method: 'POST',
      url: '/api/v1/tool-gateway/invoke',
      headers: { 'x-capability-token': token.token },
      payload: { toolName: 'workbench.tasks.update_fields', args: { taskId: 'tsk_contract' } },
    });
    expect(write.statusCode).toBe(202);
    const writeBody = ToolGatewayResponseSchema.parse(write.json());
    expect(writeBody.ok).toBe(true);
    if (writeBody.ok) expect(writeBody.mode).toBe('proposal_intercepted');

    const denied = await app!.inject({
      method: 'POST',
      url: '/api/v1/tool-gateway/invoke',
      headers: { 'x-capability-token': 'malformed-token' },
      payload: { toolName: 'workbench.tasks.list', args: {} },
    });
    expect(denied.statusCode).toBe(403);
    const deniedBody = ToolGatewayResponseSchema.parse(denied.json());
    expect(deniedBody.ok).toBe(false);
  });
});
