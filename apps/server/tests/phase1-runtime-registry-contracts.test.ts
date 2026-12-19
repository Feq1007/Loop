import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import {
  RuntimeAgentListResponseSchema,
  RuntimeAgentResponseSchema,
  RuntimeCustomToolResponseSchema,
  RuntimeDeleteResponseSchema,
  RuntimeSkillListResponseSchema,
  RuntimeSkillResponseSchema,
  RuntimeTeamListResponseSchema,
  RuntimeTeamResponseSchema,
  RuntimeToolDeleteResponseSchema,
  RuntimeToolListResponseSchema,
  ValidationErrorSchema,
} from '@workplatform/shared';
import { createIsolatedTestEnv } from './helpers/test-env.js';

const env = createIsolatedTestEnv();
let app: FastifyInstance | null = null;
let dbModule: typeof import('../src/db/index.js') | undefined;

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

describe('Phase 1 runtime registry contracts', () => {
  it('isolates the runtime registry root for tests', async () => {
    const { config } = await import('../src/config.js');
    expect(config.runtimeRoot).toBe(env.runtimeRoot);
  });

  it('validates skill, agent and team CRUD responses', async () => {
    const skill = await app!.inject({
      method: 'POST',
      url: '/api/v1/runtime/skills',
      payload: {
        id: 'contract_skill',
        name: 'Contract Skill',
        description: 'phase 1 contract skill',
        tags: ['contract'],
        requiredTools: ['net.fetch_url'],
        content: '# Contract skill',
      },
    });
    expect(skill.statusCode).toBe(200);
    expect(RuntimeSkillResponseSchema.parse(skill.json()).data.id).toBe('contract_skill');

    const skillUpdated = await app!.inject({
      method: 'PUT',
      url: '/api/v1/runtime/skills/contract_skill',
      payload: {
        name: 'Contract Skill Updated',
        description: 'updated',
        tags: ['contract'],
        requiredTools: [],
        content: '# Updated',
      },
    });
    expect(skillUpdated.statusCode).toBe(200);
    expect(RuntimeSkillResponseSchema.parse(skillUpdated.json()).data.name).toBe('Contract Skill Updated');

    const skills = await app!.inject({ method: 'GET', url: '/api/v1/runtime/skills' });
    expect(skills.statusCode).toBe(200);
    expect(RuntimeSkillListResponseSchema.parse(skills.json()).data.some((s) => s.id === 'contract_skill')).toBe(true);

    const agent = await app!.inject({
      method: 'POST',
      url: '/api/v1/runtime/agents',
      payload: {
        id: 'contract_agent',
        name: 'Contract Agent',
        description: 'phase 1 contract agent',
        modelSlot: 'cloud-reasoning',
        systemPrompt: 'Be useful.',
        skills: ['contract_skill'],
        tools: ['net.fetch_url'],
        memoryScopes: ['global'],
        budget: { maxSteps: 5, maxRuntimeSeconds: 60, maxToolCalls: 3 },
      },
    });
    expect(agent.statusCode).toBe(200);
    expect(RuntimeAgentResponseSchema.parse(agent.json()).data.id).toBe('contract_agent');

    const agentUpdated = await app!.inject({
      method: 'PUT',
      url: '/api/v1/runtime/agents/contract_agent',
      payload: {
        name: 'Contract Agent Updated',
        description: 'updated',
        modelSlot: 'cloud-reasoning',
        systemPrompt: 'Be useful.',
        skills: ['contract_skill'],
        tools: ['net.fetch_url'],
        memoryScopes: ['global'],
        budget: { maxSteps: 6, maxRuntimeSeconds: 90, maxToolCalls: 4 },
      },
    });
    expect(agentUpdated.statusCode).toBe(200);
    expect(RuntimeAgentResponseSchema.parse(agentUpdated.json()).data.name).toBe('Contract Agent Updated');

    const agents = await app!.inject({ method: 'GET', url: '/api/v1/runtime/agents' });
    expect(agents.statusCode).toBe(200);
    expect(RuntimeAgentListResponseSchema.parse(agents.json()).data.some((a) => a.id === 'contract_agent')).toBe(true);

    const team = await app!.inject({
      method: 'POST',
      url: '/api/v1/runtime/teams',
      payload: {
        id: 'contract_team',
        name: 'Contract Team',
        description: 'phase 1 contract team',
        mode: 'pipeline',
        leadAgent: 'contract_agent',
        sharedMemoryScope: 'global',
        members: [{ agentId: 'contract_agent', role: 'lead', handoffRule: 'report' }],
        budget: { maxSteps: 8, maxRuntimeSeconds: 120 },
      },
    });
    expect(team.statusCode).toBe(200);
    expect(RuntimeTeamResponseSchema.parse(team.json()).data.id).toBe('contract_team');

    const teamUpdated = await app!.inject({
      method: 'PUT',
      url: '/api/v1/runtime/teams/contract_team',
      payload: {
        name: 'Contract Team Updated',
        description: 'updated',
        mode: 'pipeline',
        leadAgent: 'contract_agent',
        sharedMemoryScope: 'global',
        members: [{ agentId: 'contract_agent', role: 'lead', handoffRule: 'report' }],
        budget: { maxSteps: 9, maxRuntimeSeconds: 150 },
      },
    });
    expect(teamUpdated.statusCode).toBe(200);
    expect(RuntimeTeamResponseSchema.parse(teamUpdated.json()).data.name).toBe('Contract Team Updated');

    const teams = await app!.inject({ method: 'GET', url: '/api/v1/runtime/teams' });
    expect(teams.statusCode).toBe(200);
    expect(RuntimeTeamListResponseSchema.parse(teams.json()).data.some((t) => t.id === 'contract_team')).toBe(true);

    for (const url of [
      '/api/v1/runtime/teams/contract_team',
      '/api/v1/runtime/agents/contract_agent',
      '/api/v1/runtime/skills/contract_skill',
    ]) {
      const removed = await app!.inject({ method: 'DELETE', url });
      expect(removed.statusCode).toBe(200);
      expect(RuntimeDeleteResponseSchema.parse(removed.json()).data.deleted).toBe(true);
    }
  });

  it('validates custom tool CRUD, blocks shell templates and rejects malformed input', async () => {
    const tool = await app!.inject({
      method: 'POST',
      url: '/api/v1/runtime/tools',
      payload: {
        name: 'contract.http_tool',
        description: 'phase 1 custom http tool',
        toolType: 'http_webhook',
        riskLevel: 'R2',
        schemaJson: { type: 'object', properties: {} },
        configJson: { url: 'https://example.com/hook' },
        enabled: true,
      },
    });
    expect(tool.statusCode).toBe(200);
    const toolBody = RuntimeCustomToolResponseSchema.parse(tool.json()).data;
    expect(toolBody.name).toBe('contract.http_tool');

    const tools = await app!.inject({ method: 'GET', url: '/api/v1/runtime/tools' });
    expect(tools.statusCode).toBe(200);
    expect(
      RuntimeToolListResponseSchema.parse(tools.json()).data.some((t) => t.name === 'contract.http_tool')
    ).toBe(true);

    const removed = await app!.inject({ method: 'DELETE', url: `/api/v1/runtime/tools/${toolBody.id}` });
    expect(removed.statusCode).toBe(200);
    const removeBody = RuntimeToolDeleteResponseSchema.parse(removed.json()).data;
    expect(removeBody.name).toBe('contract.http_tool');

    const shellTemplate = await app!.inject({
      method: 'POST',
      url: '/api/v1/runtime/tools',
      payload: {
        name: 'contract.shell_tool',
        description: 'must be blocked',
        toolType: 'shell_template',
        configJson: {},
      },
    });
    expect(shellTemplate.statusCode).toBe(403);

    const malformed = await app!.inject({
      method: 'POST',
      url: '/api/v1/runtime/skills',
      payload: { id: 'contract_bad_skill', name: 'Missing content' },
    });
    expect(malformed.statusCode).toBe(400);
    expect(ValidationErrorSchema.parse(malformed.json()).error).toBe('VALIDATION_ERROR');
  });
});
